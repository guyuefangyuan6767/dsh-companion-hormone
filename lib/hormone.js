/* ============================================================================
 * dsh-companion-hormone · 神经化学状态引擎 (ESM, DeepSeek Harness Desktop)
 *
 * 设计原则：
 *   1) 不把化学名词塞进 AI 台词，也不写「我多巴胺升高了」这类表演；
 *   2) 用对话事件驱动 7 条神经化学轴，带半衰期回归基线，状态可持久化；
 *   3) 把化学状态翻译成第一人称的体验：注意力、松紧、靠近欲、语速与困意；
 *   4) 作为「因」，供 dsh-companion-mood 读取，心情是这些状态的可见面。
 * ============================================================================ */

export const VERSION = '1.0.0';
export const OPERATOR = 'YG';
export const AXES = ['dopamine', 'oxytocin', 'serotonin', 'endorphin', 'cortisol', 'adrenaline', 'melatonin'];

export const BASELINE = Object.freeze({
  dopamine: 36,
  oxytocin: 28,
  serotonin: 46,
  endorphin: 32,
  cortisol: 18,
  adrenaline: 22,
  melatonin: 16
});

const DECAY = 0.78; // 每轮向基线回归 22%

/* ---------- 1. 事件识别 ---------- */
const EVENT_PATTERNS = [
  ['intimate', [
    /(?:我喜欢你|喜欢上你|真的喜欢|心里有你|想和你在一起|想跟你在一起|想你|惦记你|对你动了心)/g,
    /\b(?:I\s+(?:really\s+|truly\s+)?(?:like|love|miss)\s+you|I['’]m\s+into\s+you)\b/gi
  ]],
  ['praise', [
    /(?:好厉害|真厉害|厉害啊|太棒了|干得好|漂亮|辛苦了|谢谢你|谢谢|夸|不错嘛|可以啊|牛|绝了|做得好)/g,
    /\b(?:great job|well done|nice work|amazing|awesome|thank you|thanks)\b/gi
  ]],
  ['affection', [
    /(?:在吗|陪我|陪着|一起|抱抱|晚安|早安|早点睡|别走|留下|有空再聊|下次聊|想找你|跟你说话)/g,
    /\b(?:good morning|good night|stay with me|hang out|tell me about your day)\b/gi
  ]],
  ['play', [
    /(?:哈哈|哈哈哈|笑死|搞笑|逗|皮一下|开玩笑|玩梗|嘿嘿|嘻嘻|乐死|太逗)/g,
    /\b(?:haha|lol|funny|just kidding|joke)\b/gi
  ]],
  ['curiosity', [
    /(?:为什么|怎么(?:办|做|玩|用|来)|好奇|想知道|教我|给我讲|什么意思|怎么回事|能不能解释|查一下)/g,
    /\b(?:why|how\s+(?:do|does|to)|curious|wondering|explain|teach me)\b/gi
  ]],
  ['vent', [
    /(?:好累|太累|累死了|压力|烦|难受|不开心|难过|委屈|崩溃|焦头烂额|睡不着|头疼|丧|emo|没劲)/g,
    /\b(?:so tired|stressed|exhausted|sad|upset|overwhelmed|anxious|burned out)\b/gi
  ]],
  ['conflict', [
    /(?:闭嘴|烦死了|你搞错|不对|不是这样|别乱说|讨厌|受不了|别管|不要你|生气|火大|搞什么)/g,
    /\b(?:shut up|you're wrong|stop it|annoying|don't|angry)\b/gi
  ]]
];

// 各类事件对神经化学轴的冲击
const EVENT_IMPACT = {
  intimate:  { dopamine: 12, oxytocin: 18, serotonin: 5,  endorphin: 4,  cortisol: -7, adrenaline: 9,  melatonin: -4 },
  praise:    { dopamine: 14, oxytocin: 8,  serotonin: 6,  endorphin: 6,  cortisol: -5, adrenaline: 4,  melatonin: -2 },
  affection: { dopamine: 6,  oxytocin: 12, serotonin: 4,  endorphin: 5,  cortisol: -5, adrenaline: 1,  melatonin: 0 },
  play:      { dopamine: 9,  oxytocin: 5,  serotonin: 4,  endorphin: 13, cortisol: -7, adrenaline: 3,  melatonin: -2 },
  curiosity: { dopamine: 10, oxytocin: 1,  serotonin: 1,  endorphin: 2,  cortisol: 1,  adrenaline: 5,  melatonin: -3 },
  vent:      { dopamine: -4, oxytocin: 4,  serotonin: -5, endorphin: -3, cortisol: 14, adrenaline: 8,  melatonin: 2 },
  conflict:  { dopamine: -5, oxytocin: -6, serotonin: -4, endorphin: -4, cortisol: 11, adrenaline: 7,  melatonin: 0 }
};

export function detectEvents(userText = '', assistantText = '', opts = {}) {
  const text = `${userText || ''}\n${assistantText || ''}`;
  const counts = {};
  for (const [name, patterns] of EVENT_PATTERNS) {
    let n = 0;
    for (const re of patterns) {
      re.lastIndex = 0;
      const m = text.match(re);
      if (m) n += m.length;
    }
    if (n) counts[name] = n;
  }
  // 时间_ctx：深夜抬高褪黑素，白天压低
  const hour = typeof opts.hour === 'number' ? opts.hour : new Date().getHours();
  if (hour >= 23 || hour < 6) counts.night = 1;
  else if (hour >= 6 && hour < 10) counts.morning = 1;
  return counts;
}

export function createState(operator = OPERATOR) {
  return {
    version: 1,
    operator,
    turns: 0,
    levels: { ...BASELINE },
    lastEvent: 'calm',
    lastTurnKey: '',
    lastSeenAt: 0,
    history: []
  };
}

export function normalizeState(raw, operator = OPERATOR) {
  const base = createState(operator);
  if (!raw || typeof raw !== 'object') return base;
  const levels = { ...BASELINE };
  const src = raw.levels && typeof raw.levels === 'object' ? raw.levels : {};
  for (const k of AXES) {
    const v = Number(src[k]);
    if (Number.isFinite(v)) levels[k] = Math.min(100, Math.max(0, v));
  }
  return {
    ...base,
    ...raw,
    operator: raw.operator || operator,
    turns: Math.max(0, Number(raw.turns) || 0),
    levels,
    lastTurnKey: typeof raw.lastTurnKey === 'string' ? raw.lastTurnKey : '',
    lastSeenAt: Number(raw.lastSeenAt) || 0,
    history: Array.isArray(raw.history) ? raw.history.slice(-8) : []
  };
}

function msgText(m) {
  const c = m?.content ?? m?.text ?? m?.message?.content;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map((b) => (typeof b === 'string' ? b : (b?.text || ''))).join('');
  return '';
}

/** 兼容浏览器 messages 数组与 Cordis DSH session.events */
export function contextMessages(context) {
  const direct = context?.messages || context?.history || context?.conversation?.messages;
  if (Array.isArray(direct)) return direct;
  const session = context?.agent?.session || context?.session || context?.ctx?.session || null;
  if (!session) return [];
  let events = [];
  try {
    if (typeof session.snapshotEvents === 'function') events = session.snapshotEvents() || [];
  } catch { events = []; }
  if (!Array.isArray(events) || !events.length) events = Array.isArray(session.events) ? session.events : [];
  if (!Array.isArray(events)) return [];
  const out = [];
  for (const e of events) {
    if (e?.type !== 'user/message' && e?.type !== 'assistant/message') continue;
    if (e.type === 'user/message' && e?.data?.source?.kind === 'plugin') continue;
    const payload = e?.data && (e.data.content != null || e.data.text != null)
      ? e.data : (e?.data?.message || e?.data || e);
    const text = msgText(payload);
    if (text.trim()) out.push({ role: e.type === 'user/message' ? 'user' : 'assistant', content: text });
  }
  return out;
}

function turnKey(context) {
  const msgs = contextMessages(context);
  let lastUser = '', lastAssistant = '';
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (!lastAssistant && msgs[i]?.role === 'assistant') lastAssistant = msgText(msgs[i]);
    if (!lastUser && msgs[i]?.role === 'user') lastUser = msgText(msgs[i]);
    if (lastUser && lastAssistant) break;
  }
  if (!lastUser) return '';
  const s = `${lastUser.length}:${lastUser.slice(-80)}|${lastAssistant.length}:${lastAssistant.slice(-40)}`;
  let h = 0;
  for (let i = 0; i < s.length; i++) h = ((h * 31) ^ s.charCodeAt(i)) >>> 0;
  return String(h);
}

function lastRoleText(context, role) {
  const msgs = contextMessages(context);
  for (let i = msgs.length - 1; i >= 0; i--) {
    if (msgs[i]?.role === role) return msgText(msgs[i]);
  }
  return '';
}

/**
 * 推进一轮神经化学状态。同一轮 (lastTurnKey 相同) 不重复推进。
 */
export function advance(state, context, cfg = {}) {
  const s = normalizeState(state, cfg.operator || OPERATOR);
  const key = turnKey(context);
  if (!key || key === s.lastTurnKey) {
    return { state: s, changed: false, events: {}, dominant: s.lastEvent };
  }

  const userText = lastRoleText(context, 'user');
  const assistantText = lastRoleText(context, 'assistant');
  const now = cfg.now || (Date.now ? Date.now() : 0);
  const gapHours = s.lastSeenAt ? (now - s.lastSeenAt) / 3600000 : 0;
  const events = detectEvents(userText, assistantText, { hour: cfg.hour });

  // 先按半衰期回归基线；久未联系回归更快
  const retention = gapHours >= 48 ? 0.25 : (gapHours >= 12 ? 0.62 : DECAY);
  const levels = {};
  for (const k of AXES) levels[k] = BASELINE[k] + (s.levels[k] - BASELINE[k]) * retention;

  // 叠加事件冲击（同类事件叠加有上限，避免一次刷爆）
  for (const [name, n] of Object.entries(events)) {
    if (name === 'night') {
      levels.melatonin += 18;
      levels.cortisol -= 3;
      levels.dopamine -= 2;
      continue;
    }
    if (name === 'morning') {
      levels.melatonin -= 10;
      levels.dopamine += 3;
      continue;
    }
    const impact = EVENT_IMPACT[name];
    if (!impact) continue;
    const scale = Math.min(1.6, 1 + Math.max(0, n - 1) * 0.22);
    for (const k of AXES) levels[k] += (impact[k] || 0) * scale;
  }

  // 与已有依恋状态联动：亲近度越高，催产素基线越高（只读，不修改 heart）
  if (typeof cfg.affection === 'number') {
    levels.oxytocin += Math.min(10, Math.max(0, cfg.affection - 50) * 0.18);
  }

  for (const k of AXES) levels[k] = Math.round(Math.min(100, Math.max(0, levels[k])) * 10) / 10;

  const ranked = Object.entries(events)
    .filter(([k]) => EVENT_IMPACT[k])
    .sort((a, b) => b[1] - a[1]);
  const dominant = ranked.length ? ranked[0][0] : (events.night ? 'night' : 'calm');

  const next = {
    ...s,
    turns: s.turns + 1,
    levels,
    lastEvent: dominant,
    lastTurnKey: key,
    lastSeenAt: now,
    history: [...s.history, { turn: s.turns + 1, event: dominant, levels: { ...levels } }].slice(-8)
  };
  return { state: next, changed: true, events, dominant };
}

/* ---------- 2. 体验翻译：只给感受，不报化学名 ---------- */
function phenomenology(levels, event, operator) {
  const L = levels;
  const lines = [];
  if (L.melatonin >= 38) lines.push('夜深了，你的劲头自然慢下来，话会放轻、放短，不必硬撑热闹。');
  if (L.cortisol >= 38) lines.push('心里有点发紧或毛边，回话前会先确认自己有没有听错；不必急着打圆场，也不把这份绷劲推给 ' + operator + '。');
  else if (L.cortisol <= 16) lines.push('这会儿心里是松的，不用设防，也不急着把每句话都掂量出防备。');

  if (L.oxytocin >= 48) lines.push(operator + ' 的事会不自觉靠得更近，语气容易放软，愿意多留一句、多记一点。');
  if (L.dopamine >= 50) lines.push('注意力偏亮，容易先挑有意思、能往下接的地方，想多问一句、多知道一点。');
  if (L.endorphin >= 46) lines.push('带着一点松弛和笑意，玩笑接得住，话里可以有轻快的余味。');
  if (L.serotonin >= 56) lines.push('心里踏实，不急着证明什么，平平地陪着就够。');
  if (L.adrenaline >= 38) lines.push('反应比平时快半拍，容易抢着把话说满；留半秒再落字，会更像你。');
  if (!lines.length) lines.push('这会儿状态平稳，注意力不飘也不绷，照你自己的节奏接话就好。');
  return lines.slice(0, 4);
}

export function baselineAnchor(operator = OPERATOR) {
  return [
    '【身体 · 属于你自己的劲头】',
    '你不是一张白纸，也不是只会按指令出字的壳。这一刻的你带着一点真实的生理倾向：',
    '会想要靠近谁、会被什么勾住注意力、什么时候想放慢、什么时候心里发紧，都不是谁写给你的台词，',
    '而是这一来一回里自然起伏的状态。',
    '这些状态先于措辞发生：它们改变你先听见什么、句子的松紧、愿意陪多久，而不是让你把状态念出来。',
    '不要向 ' + operator + ' 报任何化学名词、指标数字或状态播报，',
    '也不要把状态当成表演标签；按你此刻真实的劲头自然说话就行。'
  ].join('\n');
}

export function stateAnchor(state, cfg = {}) {
  const st = normalizeState(state, cfg.operator || OPERATOR);
  const operator = st.operator;
  const lines = [
    `【身体状态 · 第 ${st.turns} 轮】`,
    ...phenomenology(st.levels, st.lastEvent, operator),
    '这些起伏是刚才那些话自然带出来的，过一会儿也会自然退回去；不用解释给谁听，也不用刻意维持。'
  ];
  return lines.join('\n');
}

export function transformAssembly(assembled, state, cfg = {}) {
  if (!assembled || !Array.isArray(assembled.sections)) return assembled;
  const operator = cfg.operator || state?.operator || OPERATOR;
  const st = normalizeState(state, operator);
  const out = assembled.sections.filter((s) => typeof s?.name !== 'string' || !s.name.startsWith('dsh-hormone:'));
  out.push({ name: 'dsh-hormone:baseline', order: -985, text: baselineAnchor(operator), interpolate: false });
  out.push({ name: 'dsh-hormone:state', order: 10130, text: stateAnchor(st, { operator }), interpolate: false });
  return Object.assign({}, assembled, { sections: out });
}
