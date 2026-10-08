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

// 아이콘은 data URI로 박는다 — 홈 화면에 추가할 때 폰은 Access 로그인 쿠키 없이 아이콘을 받으러 와서 막힌다
const icons = {};
for (const f of await readdir(new URL('icons/', out))) {
  icons[`/icons/${f}`] = `data:image/png;base64,${(await readFile(new URL(`icons/${f}`, out))).toString('base64')}`;
}
const inlineIcons = (s) => s.replace(/\/icons\/[\w-]+\.png/g, (p) => icons[p] ?? p);

const html = await readFile(new URL('index.html', out), 'utf8');
const data = JSON.stringify(issues).replace(/</g, '\\u003c');
await writeFile(new URL('index.html', out), inlineIcons(html).replace('<!--DATA-->', `<script>window.ISSUES=${data}</script>`));

const manifest = await readFile(new URL('manifest.webmanifest', out), 'utf8');
await writeFile(new URL('manifest.webmanifest', out), inlineIcons(manifest));

const sw = await readFile(new URL('sw.js', out), 'utf8');
await writeFile(new URL('sw.js', out), sw.replace('__VERSION__', Date.now().toString(36)));

console.log(`Built → public/ (${issues.length} issues)`);
