/**
 * L3 — GEB
 * Input: 地図の親子・L3 の所属一覧、Git の配布対象、作業ツリーの文書とソース。
 * Output: 不整合のパスと原因。検査に失敗した場合は終了コード 1。
 * Pos: [L2](../docs/ENISHI-GEB.md) GEB のナビゲーション検査。
 * Effects/Dependencies: Node.js と Git でローカルファイルを読み、ネットワークや DB に接続しない。
 */
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = realpathSync(fileURLToPath(new URL('..', import.meta.url)));
const { maps, entryDocuments, coreFiles } = JSON.parse(readFileSync(path.join(root, 'docs/geb-scope.json'), 'utf8'));
const files = new Set(execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard', '-z'],
  { cwd: root, encoding: 'utf8' }).split('\0').filter(Boolean));
const problems = [];
const documents = new Set([...Object.keys(maps), ...entryDocuments]);
const edges = new Map();
const markdown = new Map();

function read(name) {
  const file = path.join(root, name);
  if (!files.has(name) || !existsSync(file) || !statSync(file).isFile()) {
    throw new Error(`共有対象のファイルが見つかりません: ${name}`);
  }
  const relative = path.relative(root, realpathSync(file));
  if (path.isAbsolute(relative) || relative.split(path.sep)[0] === '..') {
    throw new Error(`参照先がリポジトリ外です: ${name}`);
  }
  return file;
}

function prose(name) {
  if (markdown.has(name)) return markdown.get(name);
  const lines = [];
  let fence = '';
  for (const line of readFileSync(read(name), 'utf8').split(/\r?\n/)) {
    const mark = line.match(/^ {0,3}(`{3,}|~{3,})/);
    if (mark && !fence) fence = mark[1];
    else if (mark && mark[1].startsWith(fence) && line.trim() === mark[1]) fence = '';
    else if (!fence) lines.push(line);
  }
  const body = lines.join('\n');
  markdown.set(name, body);
  return body;
}

function headingIds(body) {
  const ids = new Set();
  for (const match of body.matchAll(/^#{1,6} +(.+)$/gm)) {
    const base = match[1].trim().toLowerCase().replace(/[^\p{L}\p{M}\p{N}_ -]/gu, '').replaceAll(' ', '-');
    let id = base;
    for (let suffix = 1; ids.has(id); suffix++) id = `${base}-${suffix}`;
    ids.add(id);
  }
  return ids;
}

function target(source, href) {
  if (/^(https?:\/\/|mailto:)/i.test(href)) return;
  const [raw, fragment] = href.split('#');
  const local = decodeURIComponent(raw);
  if (/^(?:\/|[A-Za-z][\w+.-]*:)|\\/.test(local)) throw new Error(`相対パスを使用してください: ${href}`);
  const name = local ? path.posix.join(path.posix.dirname(source), local) : source;
  read(name);
  if (fragment && (!name.endsWith('.md') || !headingIds(prose(name)).has(decodeURIComponent(fragment)))) {
    throw new Error(`見出しが見つかりません: ${href}`);
  }
  return name;
}

function links(name, body) {
  const result = new Set();
  for (const match of body.matchAll(/\[[^\]\n]*\]\((?:<([^>\n]+)>|([^\s)]+))\)/g)) {
    try {
      const destination = target(name, match[1] ?? match[2]);
      if (destination) result.add(destination);
    } catch (error) {
      problems.push(`${name}: ${error.message}`);
    }
  }
  return result;
}

for (const name of documents) {
  try { edges.set(name, links(name, prose(name))); }
  catch (error) { problems.push(`${name}: ${error.message}`); }
}
if (maps['L1.md'] !== null) problems.push('L1.md をルートとして登録してください');
for (const [name, parent] of Object.entries(maps)) {
  if (name === 'L1.md') continue;
  if (!edges.get(parent)?.has(name) || !edges.get(name)?.has(parent)) {
    problems.push(`${name}: 親地図 ${parent} との相互リンクが必要です`);
  }
  const visited = new Set([name]);
  let next = parent;
  while (next && Object.hasOwn(maps, next) && !visited.has(next) && next !== 'L1.md') {
    visited.add(next);
    next = maps[next];
  }
  if (next !== 'L1.md') problems.push(`${name}: 登録した親から L1.md に到達できません`);
}

for (const [name, owner] of Object.entries(coreFiles)) {
  try {
    const code = readFileSync(read(name), 'utf8').replace(/^\uFEFF/, '');
    const header = name.endsWith('.sql') ? code.match(/^(?:--[^\n]*(?:\n|$))+/)?.[0] : code.match(/^\/\*\*[\s\S]*?\*\//)?.[0];
    const lines = (header ?? '').split(/\r?\n/).map(line => line.replace(/^\s*(?:--|\*)\s?/, '').trim());
    if (!lines.includes('L3 — GEB')) problems.push(`${name}: L3 の識別行がありません`);
    for (const field of ['Input', 'Output', 'Pos', 'Effects/Dependencies']) {
      const values = lines.filter(line => line.startsWith(field + ':'));
      if (values.length !== 1 || !values[0].slice(field.length + 1).trim()) problems.push(`${name}: ${field} を一行で記述してください`);
    }
    const position = lines.find(line => line.startsWith('Pos:')) ?? '';
    if (!Object.hasOwn(maps, owner) || !links(name, position).has(owner) || !edges.get(owner)?.has(name)) {
      problems.push(`${name}: Pos と所属地図 ${owner} の相互リンクを確認してください`);
    }
  } catch (error) { problems.push(`${name}: ${error.message}`); }
}

for (const name of files) {
  if (/(^|\/)L2(?:-\d+)?\.md$/.test(name) && !Object.hasOwn(maps, name)) problems.push(`${name}: 地図が未登録です`);
  if (!Object.hasOwn(coreFiles, name) && /\.(?:[cm]?js|tsx?|sql)$/.test(name) && existsSync(path.join(root, name))) {
    const code = readFileSync(read(name), 'utf8');
    if (/^\uFEFF?(?:\/\*\*\r?\n \*|--) L3 — GEB\r?\n/.test(code)) {
      problems.push(`${name}: L3 の所属地図を登録してください`);
    }
  }
}
if (problems.length) {
  console.error(problems.join('\n'));
  process.exitCode = 1;
} else {
  console.log(`GEB OK: ${Object.keys(maps).length} maps, ${Object.keys(coreFiles).length} core files.`);
}
