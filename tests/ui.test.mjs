import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import postcss from 'postcss';

const ui = readFileSync(new URL('../dist/gochiusa-ui.mjs', import.meta.url), 'utf8');
test('the standalone module preserves the loader entry and card-scoped styles', () => {
  assert.match(ui, /^export function start\(\)/m);
  assert.doesNotMatch(ui, /<\/script|requestFullscreen\(\).*#chat|\.last_mes.*remove\(/i);
  const css = JSON.parse(ui.split('\n')[0].slice('const CSS = '.length, -1));
  const ast = postcss.parse(css);
  ast.walkRules(r => assert.ok(r.selectors.every(s => s.startsWith('body[data-gochiusa-town]')), r.selector));
  ast.walkAtRules(at => assert.equal(at.name, 'media'));
});
