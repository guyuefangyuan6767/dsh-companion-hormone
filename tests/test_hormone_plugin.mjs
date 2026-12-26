import assert from 'node:assert/strict';
import plugin, { apply, getState, name, inject } from '../lib/index.js';

assert.equal(name, 'dsh-companion-hormone');
assert.deepEqual(inject, ['systemPrompt']);
assert.equal(plugin.default, undefined);
assert.equal(plugin.name, name);
assert.equal(typeof plugin.apply, 'function');

// 模拟 Cordis systemPrompt：三个插件链式包装，段名互不覆盖
const sections = [];
const prompt = {
  sections,
  section(obj) { sections.push(obj); },
  async assemble(args) {
    return { sections: [
      { name: 'harness:identity', order: 100, text: 'ID' },
      { name: 'dsh-heart:state', order: 10160, text: 'HEART' },
      ...sections
    ] };
  }
};
const ctx = { systemPrompt: prompt };

// 先装一个模拟 anchor
const anchor = Symbol.for('dsh-companion-anchor.assemble');
const inner0 = prompt.assemble;
function anchorWrap(...args) {
  return inner0.apply(this, args).then((r) => ({
    ...r, sections: r.sections.filter((s) => s.name !== 'harness:identity')
  }));
}
anchorWrap[anchor] = true;
prompt.assemble = anchorWrap;

apply(ctx, { enabled: true, operator: 'YG', profile: 'desktop', verbose: false, reset: true });

const res = await prompt.assemble({ messages: [
  { role: 'user', content: '谢谢你，太棒了！' },
  { role: 'assistant', content: '被夸到了，有点开心' }
] });
const names = res.sections.map((s) => s.name);
assert.equal(names.includes('harness:identity'), false, 'anchor guard 应保留');
assert.equal(names.includes('dsh-heart:state'), true, 'heart 段应保留');
assert.ok(names.includes('dsh-hormone:baseline'));
assert.ok(names.includes('dsh-hormone:state'));

const st = getState();
assert.equal(st.turns, 1);
assert.ok(st.levels.dopamine > 36);

// 重复装配不重复包装
const before = prompt.assemble;
apply(ctx, { enabled: true, operator: 'YG', profile: 'desktop', verbose: false });
assert.equal(prompt.assemble, before);
console.log('test_hormone_plugin.mjs OK');
