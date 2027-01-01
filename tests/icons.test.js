'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const ICON = require('../server/lib/icons');
const { publicCatalog } = require('../server/store/catalog');

const ROOT = path.join(__dirname, '..');
const read = (file) => fs.readFileSync(path.join(ROOT, file), 'utf8');

function filesIn(dir) {
  return fs.readdirSync(path.join(ROOT, dir), { withFileTypes: true, recursive: true })
    .filter((e) => e.isFile() && /\.(js|css|html)$/.test(e.name) && !e.name.endsWith('.min.js'))
    .map((e) => path.relative(ROOT, path.join(e.parentPath, e.name)));
}

test('the UI has no emojis (use an icon from tools/icons instead)', () => {
  const EMOJI = /\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F|[\u{1F000}-\u{1FAFF}⚔❤⚑➤▶◀]/u;
  const found = [];
  for (const file of [...filesIn('public'), ...filesIn('server'), ...filesIn('recaps'), 'server.js']) {
    // Comments may keep them: they are the gags' nicknames.
    const code = read(file)
      .replace(/<!--[\s\S]*?-->|\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ''))
      .replace(/(^|\s)\/\/.*$/gm, '');
    code.split('\n').forEach((line, i) => EMOJI.test(line) && found.push(`${file}:${i + 1}: ${line.trim().slice(0, 100)}`));
  }
  assert.deepEqual(found, []);
});

test('every icon used by name exists', () => {
  const kebab = new Set(Object.keys(ICON).map((n) => n.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)));
  for (const file of filesIn('public')) {
    if (file.endsWith('icons.css')) continue;
    const text = read(file);
    for (const [, name] of text.matchAll(/\bICON\.(\w+)/g)) assert.ok(ICON[name], `${file}: ICON.${name}`);
    for (const [, name] of text.matchAll(/(?:\bico |--)ico-([\w-]+)/g)) assert.ok(kebab.has(name), `${file}: ${name}`);
  }
  for (const item of publicCatalog()) assert.ok(ICON[item.icon], `store item ${item.id}: ${item.icon}`);
  for (const [, name] of read('server/badges.js').matchAll(/\bicon: '(\w+)'/g)) assert.ok(ICON[name], `badge icon ${name}`);
});

test('client and server share one icon list', () => {
  const pairs = (file) => read(file).match(/^ {2}\w+: '.*',$/gm);
  assert.deepEqual(pairs('public/js/shared/icons.js'), pairs('server/lib/icons.js'));
});

test('the app and the recap videos use the same 3D icons', () => {
  const art = JSON.parse(read('tools/icons/art.json'));
  const codes = Object.keys(art).map((n) => `U+${ICON[n].charCodeAt(0).toString(16).toUpperCase()}`).join(', ');
  for (const file of ['public/icons.css', 'recaps/templates/_shared/recap.css']) {
    assert.ok(read(file).includes(`unicode-range: ${codes};`), file);
  }
});
