#!/usr/bin/env node
// 从 hsbg.cards 37.2 补丁说明页（离线 HTML）提取结构化数据。
// 用法: node tools/extract-hsbg-37-2.mjs [html] [out]
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const DEFAULT_HTML = path.join(ROOT, '网页数据', 'hsbg', '37.2 第15赛季：扭曲帝国 — 第15赛季 — 炉石传说酒馆战棋.html');
const DEFAULT_OUT = path.join(ROOT, 'data', 'meta', 'hsbg-37.2.page.json');

const htmlPath = process.argv[2] || DEFAULT_HTML;
const outPath = process.argv[3] || DEFAULT_OUT;

const html = fs.readFileSync(htmlPath, 'utf8');

// Next.js RSC: self.__next_f.push([1,"..."]) —— 参数是合法 JSON 数组字面量
const parts = [];
let idx = 0;
const needle = 'self.__next_f.push(';
for (;;) {
  const s = html.indexOf(needle, idx);
  if (s < 0) break;
  const i = s + needle.length;
  let depth = 0, inStr = false, esc = false, j = i;
  for (; j < html.length; j++) {
    const ch = html[j];
    if (inStr) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inStr = false;
      continue;
    }
    if (ch === '"') { inStr = true; continue; }
    if (ch === '(') depth++;
    else if (ch === ')') { if (depth === 0) break; depth--; }
  }
  try {
    const arr = JSON.parse(html.slice(i, j));
    if (Array.isArray(arr) && typeof arr[1] === 'string') parts.push(arr[1]);
  } catch { /* 跳过无法解析的块 */ }
  idx = j + 1;
}
if (!parts.length) throw new Error('未找到 Next.js payload');

const flight = parts.join('');
// 航班数据按行分块: <id>:<payload>
const rows = flight.split('\n');
let data = null;
for (const row of rows) {
  const ci = row.indexOf(':');
  if (ci < 0) continue;
  const body = row.slice(ci + 1);
  if (!body.startsWith('[') && !body.startsWith('{')) continue;
  let obj;
  try { obj = JSON.parse(body); } catch { continue; }
  // 目标是 ["$","$Lxxx",null,{"data":{...}}]
  if (Array.isArray(obj) && obj[3] && obj[3].data && obj[3].data.sections) {
    data = obj[3].data;
    break;
  }
  if (obj && obj.data && obj.data.sections) { data = obj.data; break; }
}
if (!data) throw new Error('未找到补丁页数据对象');

const out = {
  patch: data.currentPatch,
  previousPatch: data.previousPatch,
  season: data.season,
  generatedAt: data.generatedAt,
  titleOverride: data.titleOverride || '',
  summaryOverride: data.summaryOverride || '',
  summary: data.summary || {},
  intro: data.intro || '',
  overview: data.summary || {},
  sections: data.sections,
  staying: data.staying || [],
  tips: data.tips || {},
  event: data.event || null,
  source: 'https://hsbg.cards/zh-cn/patch-notes/37.2',
};
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, JSON.stringify(out, null, 1), 'utf8');
const cardTotal = out.sections.reduce((n, s) => n + (s.cards || []).length, 0);
console.log('写出', outPath);
console.log('分区', out.sections.length, '· 分区卡牌', cardTotal, '· 保留卡牌', out.staying.length, '· tips', Object.keys(out.tips).length);
