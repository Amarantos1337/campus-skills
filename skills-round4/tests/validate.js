#!/usr/bin/env node
'use strict';

// Usage: node 第四批/tests/validate.js [path-to-source-markdown]
// Read-only audit; titles and descriptions must be present verbatim in each SKILL.md.
const fs = require('fs');
const path = require('path');
const os = require('os');
const root = path.resolve(__dirname, '..');
const source = process.argv[2] || path.join(os.homedir(), 'Downloads', '1000个全新Skill选题.md');
const errors = [];
const fail = (where, message) => errors.push(`${where}: ${message}`);
function read(file) {
  try { return fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''); }
  catch (err) { fail(file, `无法读取 (${err.message})`); return null; }
}
const sourceText = read(source);
const topics = new Map();
if (sourceText !== null) {
  for (const line of sourceText.split(/\r?\n/)) {
    const match = line.match(/^\s*(\d+)\.\s+\*\*(.+?)\*\*：(.+?)\s*$/u);
    if (!match) continue;
    const number = Number(match[1]);
    if (topics.has(number)) fail(source, `重复题号 ${number}`);
    topics.set(number, { title: match[2], description: match[3] });
  }
  if (topics.size !== 1000) fail(source, `找到 ${topics.size} 个选题，应为 1000`);
  for (let n = 1; n <= 1000; n++) if (!topics.has(n)) fail(source, `缺少题号 ${n}`);
}
const expected = new Set(Array.from({ length: 1000 }, (_, i) => `skill-${String(i + 1).padStart(4, '0')}`));
let entries = [];
try { entries = fs.readdirSync(root, { withFileTypes: true }); }
catch (err) { fail(root, `无法列目录 (${err.message})`); }
const actual = entries.filter(entry => entry.isDirectory() && /^skill-/.test(entry.name)).map(entry => entry.name);
for (const name of actual) if (!expected.has(name)) fail(name, '非预期技能目录');
if (actual.length !== 1000) fail(root, `找到 ${actual.length} 个 skill- 目录，应为 1000`);
const pngSignature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
for (let n = 1; n <= 1000; n++) {
  const name = `skill-${String(n).padStart(4, '0')}`;
  const dir = path.join(root, name);
  if (!fs.existsSync(dir) || !fs.statSync(dir).isDirectory()) { fail(name, '目录不存在'); continue; }
  const doc = read(path.join(dir, 'SKILL.md'));
  if (doc !== null) {
    const fm = doc.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
    if (!fm) fail(name, '缺少 YAML frontmatter');
    else {
      const fields = fm[1].split(/\r?\n/);
      const field = key => fields.filter(line => new RegExp(`^${key}:\\s*`).test(line));
      const names = field('name');
      const descriptions = field('description');
      if (names.length !== 1 || names[0].replace(/^name:\s*/, '').trim().replace(/^['"]|['"]$/g, '') !== name) fail(name, `frontmatter name 应为 ${name}`);
      if (descriptions.length !== 1 || !descriptions[0].replace(/^description:\s*/, '').trim().replace(/^['"]|['"]$/g, '').trim()) fail(name, 'frontmatter description 为空或缺失');
    }
    for (const section of ['输入', '处理步骤', '输出', '异常情况']) {
      if (!new RegExp(`^##\\s+${section}\\s*$`, 'm').test(doc)) fail(name, `缺少章节 ${section}`);
    }
    const topic = topics.get(n);
    if (topic) {
      if (!doc.includes(topic.title)) fail(name, `缺少原题名 ${topic.title}`);
      if (!doc.includes(topic.description)) fail(name, '缺少完整原始选题描述');
    }
  }
  const yaml = read(path.join(dir, 'agents', 'openai.yaml'));
  if (yaml !== null) {
    if (!/^interface:\s*$/m.test(yaml)) fail(name, 'openai.yaml 缺少 interface');
    for (const field of ['display_name', 'short_description', 'icon_small', 'brand_color']) {
      if (!new RegExp(`^\\s+${field}:\\s*\\S`, 'm').test(yaml)) fail(name, `openai.yaml 缺少 ${field}`);
    }
  }
  const icon = path.join(dir, 'assets', 'icon.png');
  try {
    const bytes = fs.readFileSync(icon);
    if (bytes.length < 8 || !bytes.subarray(0, 8).equals(pngSignature)) fail(name, 'icon.png 签名无效');
  } catch (err) { fail(name, `无法读取 icon.png (${err.message})`); }
}
if (errors.length) {
  console.error(`校验失败：${errors.length} 项问题`);
  for (const error of errors) console.error(`- ${error}`);
  process.exitCode = 1;
} else {
  console.log('校验通过：1000 个技能的目录、元数据、PNG 签名、章节和原选题一致。');
}
