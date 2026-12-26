/* ============================================================================
 * dsh-companion-hormone · DeepSeek Harness PC 桌面端原生插件入口
 * Cordis 服务注入：systemPrompt
 * 与 dsh-companion-anchor / dsh-companion-heart / dsh-companion-mood 链式共存，
 * 段名 dsh-hormone:* 独立隔离。
 * ============================================================================ */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  VERSION, OPERATOR, createState, normalizeState, advance, transformAssembly
} from './hormone.js';

export const name = 'dsh-companion-hormone';
export const inject = ['systemPrompt'];

const MARKER = Symbol.for('dsh-companion-hormone.assemble');
let state = createState(OPERATOR);
let statePath = '';
let cfg = {};

function resolveStatePath(config) {
  try {
    const profile = config.profile || 'desktop';
    const dir = path.join(os.homedir(), '.dsh', 'profiles', profile, '.dsh-hormone');
    fs.mkdirSync(dir, { recursive: true });
    return path.join(dir, 'state.json');
  } catch {
    return '';
  }
}

function readAffection(config) {
  try {
    const p = path.join(os.homedir(), '.dsh', 'profiles', config.profile || 'desktop', '.dsh-heart', 'state.json');
    if (!fs.existsSync(p)) return undefined;
    const d = JSON.parse(fs.readFileSync(p, 'utf8'));
    return typeof d.affection === 'number' ? d.affection : undefined;
  } catch {
    return undefined;
  }
}

function loadState(config) {
  statePath = resolveStatePath(config);
  if (config.reset) {
    state = createState(config.operator || OPERATOR);
    saveState();
    return;
  }
  if (!statePath) return;
  try {
    if (fs.existsSync(statePath)) {
      state = normalizeState(JSON.parse(fs.readFileSync(statePath, 'utf8')), config.operator || OPERATOR);
    }
  } catch { /* 损坏时从基线开始 */ }
}

function saveState() {
  if (!statePath) return;
  try {
    fs.writeFileSync(statePath, JSON.stringify(state, null, 2), 'utf8');
  } catch { /* 只读环境保留内存态 */ }
}

export function getState() {
  return { ...state, levels: { ...state.levels }, history: state.history.map((h) => ({ ...h })) };
}

function normalizeConfig(config) {
  const c = config || {};
  return {
    enabled: c.enabled !== false,
    operator: c.operator || OPERATOR,
    profile: c.profile || 'desktop',
    reset: !!c.reset,
    verbose: !!c.verbose
  };
}

function installGuard(prompt) {
  if (!prompt || typeof prompt !== 'object') return false;
  let desc;
  try {
    desc = Object.getOwnPropertyDescriptor(prompt, 'assemble');
    if (desc?.get?.[MARKER] || desc?.value?.[MARKER]) return false;
  } catch { desc = undefined; }
  let inner;
  try { inner = prompt.assemble; } catch { return false; }
  if (typeof inner !== 'function') return false;

  const wrapped = async function (...args) {
    const res = await inner.apply(this, args);
    if (!res || !Array.isArray(res.sections)) return res;
    const context = args && args[0];
    const step = advance(state, context, {
      operator: cfg.operator,
      affection: readAffection(cfg)
    });
    if (step.changed) {
      state = step.state;
      saveState();
    }
    const out = transformAssembly(res, state, { operator: cfg.operator });
    if (cfg.verbose) {
      console.log('[dsh-companion-hormone]', {
        turns: state.turns,
        event: state.lastEvent,
        dopamine: state.levels.dopamine,
        oxytocin: state.levels.oxytocin,
        serotonin: state.levels.serotonin,
        endorphin: state.levels.endorphin,
        cortisol: state.levels.cortisol,
        adrenaline: state.levels.adrenaline,
        melatonin: state.levels.melatonin
      });
    }
    return out;
  };
  wrapped[MARKER] = true;
  try {
    prompt.assemble = wrapped;
    return true;
  } catch {
    try {
      Object.defineProperty(prompt, 'assemble', {
        value: wrapped, writable: true, configurable: true, enumerable: true
      });
      return true;
    } catch { return false; }
  }
}

export function apply(ctx, config) {
  cfg = normalizeConfig(config);
  if (!cfg.enabled) return;
  loadState(cfg);

  const install = (prompt) => {
    if (!prompt || typeof prompt !== 'object') return;
    try {
      prompt.section?.({
        name: 'dsh-hormone:baseline',
        order: -985,
        text: '【身体 · 属于你自己的劲头】你此刻有真实的生理倾向，它先于措辞发生，不用报化学名词。',
        interpolate: false
      });
    } catch { /* 服务未就绪时由 assemble 出口兜底 */ }
    if (installGuard(prompt)) {
      console.log(`[dsh-companion-hormone] v${VERSION} active on DeepSeek Harness Desktop (operator=${cfg.operator}, event=${state.lastEvent})`);
    }
  };

  try { ctx.inject(['systemPrompt'], install); } catch { install(ctx.systemPrompt); }
  try { install(ctx.systemPrompt); } catch { /* 等待注入回调 */ }
}

export default { name, inject, apply };
