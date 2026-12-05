import fs from 'node:fs';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Buffer } from 'node:buffer';

function card(file) {
  const png = fs.readFileSync(new URL(file, import.meta.url));
  for (let i = 8; i + 12 <= png.length; ) {
    const size = png.readUInt32BE(i);
    if (png.toString('ascii', i + 4, i + 14) === 'tEXtchara\0')
      return JSON.parse(Buffer.from(png.toString('ascii', i + 14, i + 8 + size), 'base64')).data;
    i += 12 + size;
  }
  throw Error('PNG has no card');
}
const old = card('../src/角色卡/gochiusa.png'),
  next = card('../dist/木结构小镇-远程版.png');
const ui = next.extensions.tavern_helper.scripts.find(s => s.name === '木结构小镇 · 聊天界面');
test('published content and MVU scripts survive the UI-only rebuild', () => {
  const { extensions, character_version, ...content } = next;
  const { extensions: baseline, character_version: oldVersion, ...expected } = old;
  assert.deepEqual(content, expected);
  assert.deepEqual(
    extensions.tavern_helper.scripts.filter(s => s !== ui),
    baseline.tavern_helper.scripts.filter(s => s.name !== '移除非最新楼层'),
  );
  assert.deepEqual(
    extensions.regex_scripts.filter(r => !r.markdownOnly),
    baseline.regex_scripts.filter(r => !r.markdownOnly),
  );
});
test('only the character script imports the fixed Pages module, never a message floor', () => {
  assert.ok(ui.enabled);
  assert.deepEqual(
    [...ui.content.matchAll(/import\('([^']+)'\)/g)].map(m => m[1]),
    ['https://henryd2341.github.io/gochiusa-sim/dist/gochiusa-ui.mjs'],
  );
  assert.doesNotMatch(ui.content, /const CSS|const PROFILES|data:image|\.gt-ui/);
  for (const rule of next.extensions.regex_scripts.filter(r => !r.disabled))
    assert.doesNotMatch(rule.replaceString, /<iframe|<script|gochiusa-sim\/dist/i);
  for (const msg of next.alternate_greetings) {
    let display = msg;
    for (const r of next.extensions.regex_scripts.filter(
      r => r.markdownOnly && !r.disabled && r.findRegex.startsWith('/'),
    )) {
      const end = r.findRegex.lastIndexOf('/');
      display = display.replace(new RegExp(r.findRegex.slice(1, end), r.findRegex.slice(end + 1)), r.replaceString);
    }
    assert.ok(display.includes('<details>'));
    assert.ok(!display.includes('JSONPatch'));
    assert.ok(display.includes('Rabbit House'));
  }
});
