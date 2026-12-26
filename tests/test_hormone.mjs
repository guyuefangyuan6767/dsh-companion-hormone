import assert from 'node:assert/strict';
import {
  AXES, BASELINE, createState, normalizeState, detectEvents, advance,
  baselineAnchor, stateAnchor, transformAssembly
} from '../lib/hormone.js';

const ctx = (user, assistant = '') => ({ messages: [
  { role: 'user', content: user },
  { role: 'assistant', content: assistant }
] });

// 1. 基线与归一化
const s0 = createState('YG');
assert.equal(Object.keys(s0.levels).length, 7);
for (const k of AXES) assert.equal(s0.levels[k], BASELINE[k]);
const norm = normalizeState({ levels: { dopamine: 999, cortisol: -5 }, turns: -3 }, 'YG');
assert.equal(norm.levels.dopamine, 100);
assert.equal(norm.levels.cortisol, 0);
assert.equal(norm.turns, 0);

// 2. 事件识别与冲击方向
const ev = detectEvents('你太棒了，辛苦了！我喜欢你', '', { hour: 2 });
assert.ok(ev.praise > 0 && ev.intimate > 0 && ev.night === 1);
const r1 = advance(s0, ctx('好厉害！太棒了', '谢谢，我也有点开心'), { hour: 14, now: 1000 });
assert.ok(r1.changed);
assert.ok(r1.state.levels.dopamine > BASELINE.dopamine, '夸奖应抬高多巴胺');
assert.ok(r1.state.levels.oxytocin > BASELINE.oxytocin);
assert.equal(r1.state.turns, 1);

// 3. 同轮去重
const r1again = advance(r1.state, ctx('好厉害！太棒了', '谢谢，我也有点开心'), { hour: 14, now: 1000 });
assert.equal(r1again.changed, false);
assert.equal(r1again.state.turns, 1);

// 4. 半衰期回归 + 倾诉抬高皮质醇
const r2 = advance(r1.state, ctx('好累啊压力好大，烦死了', '听起来今天挺难熬'), { hour: 15, now: 2000 });
assert.ok(r2.state.levels.cortisol > r1.state.levels.cortisol + 8, '倾诉应明显抬高皮质醇');
assert.ok(r2.state.levels.dopamine < r1.state.levels.dopamine, '上一轮多巴胺应回落');
assert.equal(r2.state.turns, 2);

// 5. 深夜抬高褪黑素
const r3 = advance(r2.state, ctx('睡不着', '那我陪你待会儿'), { hour: 1, now: 3000 });
assert.ok(r3.state.levels.melatonin > BASELINE.melatonin + 10);

// 6. Cordis session.events 兼容
const cordisCtx = { agent: { session: { events: [
  { type: 'user/message', data: { content: '哈哈太逗了' } },
  { type: 'assistant/message', data: { content: '被你逗笑了' } }
] } } };
const r4 = advance(r3.state, cordisCtx, { hour: 12, now: 4000 });
assert.equal(r4.changed, true);
assert.ok(r4.state.levels.endorphin > r3.state.levels.endorphin);

// 7. 认知段：不报化学名词、段名隔离
const anchor = baselineAnchor('YG');
for (const bad of ['多巴胺', '皮质醇', '催产素', '血清素', '褪黑素', '肾上腺素', '内啡肽']) {
  assert.equal(anchor.includes(bad), false, `首锚不应出现 ${bad}`);
}
const assembled = { sections: [
  { name: 'dsh-heart:state', order: 10160, text: 'A' },
  { name: 'dsh-hormone:state', order: 10130, text: 'OLD' },
  { name: 'other', order: 100, text: 'B' }
] };
const out = transformAssembly(assembled, r4.state);
assert.deepEqual(out.sections.map((x) => x.name), [
  'dsh-heart:state', 'other', 'dsh-hormone:baseline', 'dsh-hormone:state'
]);
assert.ok(stateAnchor(r4.state).includes('第 4 轮'));
console.log('test_hormone.mjs OK');
