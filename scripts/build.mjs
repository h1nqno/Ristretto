// src/ + data/issues/ → public/. 최근 호들을 index.html 안에 박는다(서버·DB 없음).
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises';

const KEEP = 30; // 페이지에 싣는 최근 호 수. 그보다 오래된 호는 git에만 남는다.
const root = new URL('..', import.meta.url);
const out = new URL('public/', root);
const issuesDir = new URL('data/issues/', root);

const files = (await readdir(issuesDir).catch(() => []))
  .filter((f) => /^\d{4}-\d{2}-\d{2}\.json$/.test(f))
  .sort()
  .reverse()
  .slice(0, KEEP);
const issues = await Promise.all(files.map(async (f) => JSON.parse(await readFile(new URL(f, issuesDir), 'utf8'))));

await rm(out, { recursive: true, force: true });
await mkdir(out);
await cp(new URL('src/', root), out, { recursive: true });

const html = await readFile(new URL('index.html', out), 'utf8');
const data = JSON.stringify(issues).replace(/</g, '\\u003c');
await writeFile(new URL('index.html', out), html.replace('<!--DATA-->', `<script>window.ISSUES=${data}</script>`));

const sw = await readFile(new URL('sw.js', out), 'utf8');
await writeFile(new URL('sw.js', out), sw.replace('__VERSION__', Date.now().toString(36)));

console.log(`빌드 완료 → public/ (호 ${issues.length}개)`);
