import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import postcss from 'postcss';
import { characterStaticInfo as profiles } from '../src/角色卡/前端界面/characters.ts';

const root = fileURLToPath(new URL('../', import.meta.url));
const card = path.join(root, 'src/角色卡');
const read = name => fs.readFileSync(path.join(card, name), 'utf8').replaceAll('\r\n', '\n');
const scope = 'body[data-gochiusa-town]';
const rules = postcss.root();
// Reuse the shipped palette and component rules, never its page resets or global imports.
const shared = new Set([
  '.shop-popularity-row',
  '.option-card',
  '.option-card strong',
  '.option-card span',
  '.option-card:hover',
  '.status-chip',
  '.brand-main',
  '.brand-sub',
  '.btn',
  '.btn:hover',
  '.btn.active',
  '.char-chip',
  '.char-name',
]);
for (const rule of postcss.parse(read('前端界面/main.css')).nodes) {
  if (rule.type !== 'rule') continue;
  const target =
    rule.selector === ':root'
      ? scope
      : rule.selector === "[data-theme='theme-midnight-salon']"
        ? scope + '[data-gochiusa-town="night"]'
        : rule.selector === '.bg-pattern'
          ? scope + ' #bg1::after'
          : shared.has(rule.selector)
            ? scope + ' .gt-ui ' + rule.selector
            : null;
  if (target) rules.append(rule.clone({ selector: target }));
}
const host = postcss.parse(read('宿主界面/host.css'));
host.walkRules(rule => {
  rule.selectors = rule.selectors.map(sel => (sel.startsWith('&') ? scope + sel.slice(1) : scope + ' ' + sel));
});
rules.append(host);
rules.walkComments(comment => comment.remove());
const css = rules.toString();
const logo =
  'data:image/svg+xml;base64,' + Buffer.from(read('前端界面/assets/icons/title_brown.svg')).toString('base64');
const output = path.join(root, 'dist/gochiusa-ui.mjs');
fs.mkdirSync(path.dirname(output), { recursive: true });
fs.writeFileSync(
  output,
  'const CSS = ' +
    JSON.stringify(css) +
    ';\nconst PROFILES = ' +
    JSON.stringify(profiles) +
    ';\nconst LOGO = ' +
    JSON.stringify(logo) +
    ';\n' +
    read('宿主界面/skin.js'),
);
