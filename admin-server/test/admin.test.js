import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { Auth } from '../auth.js';
import { ID_PATTERN, checkLink, formatGames, parseGames, saveGame } from '../games.js';
import { createAdmin } from '../server.js';
import { LIMITS, findSecrets, gameFiles, unzip, wrapHtml } from '../upload.js';
import { FakeGitHub, TOKEN, listen } from './fake-github.js';
import { makeZip } from './zip.js';

const PASSWORD = 'correct-horse-battery';
const HTML = '<!doctype html><title>게임</title><script>1</script>';
const LIST = readFileSync(new URL('../../games.json', import.meta.url), 'utf8');
const SMALL = {
  games: [
    { id: 'isle', title: '섬', genre: '배틀로얄', desc: '섬 게임', multiplayer: true, url: 'https://isle.onrender.com' },
    { id: 'gear', title: '기어', genre: '액션', desc: '차', ready: false, fallback: 'https://claude.ai/a' },
    { id: 'kart', title: '카트', genre: '레이싱', desc: '달리기', ready: true, fallback: 'https://claude.ai/k', art: 'kart' },
  ],
};

let github, hub, admin, base, cookie, live;

before(async () => {
  hub = createServer((req, res) => {
    const path = decodeURIComponent(req.url.split('?')[0].slice(1));
    const sha = live.files.get(path);
    res.writeHead(sha ? 200 : 404);
    res.end(sha ? live.blobs.get(sha) : 'none');
  });
  hub.url = await listen(hub);
});
after(() => { hub.close(); hub.closeAllConnections(); });

beforeEach(async () => {
  github = live = new FakeGitHub({
    'games.json': formatGames(SMALL),
    'index.html': 'hub',
    'games/kart/index.html': HTML,
    'games/kart/img/car.png': 'png',
    'covers/kart.jpg': 'jpg',
  });
  const api = await listen(github.server);
  admin = createAdmin({ ADMIN_PASSWORD: PASSWORD, GITHUB_TOKEN: TOKEN, GITHUB_REPO: 'me/hub', GITHUB_API: api, HUB_URL: hub.url, INSECURE_COOKIE: '1' });
  base = await listen(admin);
  const login = await call('login', { password: PASSWORD }, { cookie: '' });
  cookie = login.headers.get('set-cookie').split(';')[0];
});
afterEach(() => {
  for (const server of [admin, github.server]) {
    server.close();
    server.closeAllConnections();
  }
});

async function call(path, body, { cookie: jar = cookie, headers = {} } = {}) {
  const post = body !== undefined;
  const response = await fetch(`${base}/api/${path}`, {
    method: post ? 'POST' : 'GET',
    headers: { cookie: jar, ...(post && { 'X-Hub-Admin': '1' }), ...headers },
    body: !post ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body),
  });
  return { status: response.status, headers: response.headers, body: await response.json() };
}

function frame(form, parts = []) {
  const head = { mode: 'new', id: 'newgame', title: '새 게임', genre: '퍼즐', desc: '설명', ...form, parts: parts.map(({ kind, name, data }) => ({ kind, name, size: Buffer.byteLength(data) })) };
  return Buffer.concat([Buffer.from(`${JSON.stringify(head)}\n`), ...parts.map(({ data }) => Buffer.from(data))]);
}
const code = (data) => [{ kind: 'code', data }];
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

/* ---------- 로그인 ---------- */

test('로그인하지 않으면 아무것도 읽거나 바꿀 수 없다', async () => {
  const head = github.head;
  for (const [path, body] of [['state'], ['live?path=games.json&sha=x'], ['save', frame({ source: { type: 'link', url: 'https://a.com' } })], ['delete', { id: 'kart' }], ['order', { ids: [] }], ['logout', {}]]) {
    for (const jar of ['', 'hub=9999999999999.abc', 'hub=9999999999999', 'hub=']) assert.equal((await call(path, body, { cookie: jar })).status, 401, path);
  }
  assert.equal(github.head, head);
  assert.deepEqual(github.log, []);
});

test('비밀번호를 여러 번 틀리면 잠긴다', async () => {
  for (let i = 0; i < 8; i++) assert.equal((await call('login', { password: `x${i}` })).status, 401);
  assert.equal((await call('login', { password: PASSWORD })).status, 429);
  assert.equal((await call('login', { password: PASSWORD }, { headers: { 'cf-connecting-ip': '9.9.9.9' } })).status, 200);
  assert.equal((await call('state')).status, 200);
});

test('이상한 로그인 값은 거절한다', async () => {
  for (const password of [null, 1, {}, [PASSWORD], '']) assert.equal((await call('login', { password })).status, 401);
});

test('다른 사이트에서 보낸 요청은 거절한다', async () => {
  const body = { id: 'kart' };
  assert.equal((await call('delete', body, { headers: { 'X-Hub-Admin': '' } })).status, 403);
  for (const site of ['cross-site', 'same-site', 'none']) assert.equal((await call('delete', body, { headers: { 'Sec-Fetch-Site': site } })).status, 403);
  assert.ok(github.files.has('games/kart/index.html'));
});

test('세션은 7일 뒤와 비밀번호를 바꾼 뒤에 풀린다', () => {
  let now = 1e12;
  const auth = new Auth({ password: PASSWORD, secret: 's', now: () => now });
  const set = auth.issue();
  const jar = set.split(';')[0];
  assert.match(set, /^__Host-hub=.*; Path=\/; HttpOnly; SameSite=Strict; Secure$/);
  assert.ok(auth.valid(jar));
  assert.ok(auth.valid(`a=1; ${jar}`));
  assert.ok(!new Auth({ password: 'other-password', secret: 's', now: () => now }).valid(jar));
  assert.ok(!new Auth({ password: PASSWORD, secret: 't', now: () => now }).valid(jar));
  assert.ok(!auth.valid(jar.replace(/=(\d+)/, (_, n) => `=${Number(n) + 1}`)));
  now += 7 * 86400_000 + 1;
  assert.ok(!auth.valid(jar));
});

test('설정이 빠지면 무엇이 빠졌는지 알려 주고 잠가 둔다', async () => {
  for (const [env, keys] of [[{}, ['GITHUB_TOKEN', 'ADMIN_PASSWORD']], [{ GITHUB_TOKEN: 'x', ADMIN_PASSWORD: 'short' }, ['ADMIN_PASSWORD']], [{ ADMIN_PASSWORD: PASSWORD }, ['GITHUB_TOKEN']]]) {
    const server = createAdmin({ GITHUB_REPO: 'me/hub', ...env });
    const url = await listen(server);
    const session = await (await fetch(`${url}/api/session`)).json();
    assert.deepEqual(session.setup.map((item) => item.key), keys);
    assert.equal(session.signedIn, false);
    assert.equal((await fetch(`${url}/api/state`)).status, 503);
    assert.equal((await fetch(`${url}/api/login`, { method: 'POST', body: '{}' })).status, 503);
    assert.equal((await fetch(`${url}/healthz`)).status, 200);
    server.close();
    server.closeAllConnections();
  }
});

test('값을 잘못 넣은 경우를 알려 주되 값은 드러내지 않는다', async () => {
  const pat = `github_pat_${'Ab1'.repeat(12)}`;
  const cases = [
    [{ GITHUB_TOKEN: ' ', ADMIN_PASSWORD: '' }, { GITHUB_TOKEN: /비어/, ADMIN_PASSWORD: /비어/ }],
    [{ TOKEN: pat, ADMIN_PASSWORD: PASSWORD }, { GITHUB_TOKEN: /다른 이름/ }],
    [{ [pat]: 'GITHUB_TOKEN', ADMIN_PASSWORD: PASSWORD }, { GITHUB_TOKEN: /Key 칸에 들어/ }],
    [{ GITHUB_REPO: pat, ADMIN_PASSWORD: PASSWORD }, { GITHUB_TOKEN: /다른 이름/, GITHUB_REPO: /저장소 이름/ }],
    [{ github_token: pat, 'Admin-Password': ` ${PASSWORD}\n` }, {}],
    [{ GITHUB_TOKEN: '', Github_Token: pat, ADMIN_PASSWORD: PASSWORD }, {}],
  ];
  for (const [env, expected] of cases) {
    const server = createAdmin({ GITHUB_REPO: 'me/hub', ...env });
    const url = await listen(server);
    const body = await (await fetch(`${url}/api/session`)).text();
    assert.ok(!body.includes(pat) && !body.includes(PASSWORD));
    const { setup } = JSON.parse(body);
    assert.deepEqual(setup.map((item) => item.key), Object.keys(expected));
    for (const { key, why } of setup) assert.match(why, expected[key]);
    if (!setup.length) assert.equal((await fetch(`${url}/api/login`, { method: 'POST', headers: { 'X-Hub-Admin': '1' }, body: JSON.stringify({ password: PASSWORD }) })).status, 200);
    server.close();
    server.closeAllConnections();
  }
});

test('정해진 파일만 보여 준다', async () => {
  for (const path of ['/', '/admin.js', '/admin.css', '/assets/covers.js', '/assets/fonts/wanted-sans.css']) assert.equal((await fetch(base + path)).status, 200, path);
  for (const path of ['/server.js', '/../server.js', '/%2e%2e/server.js', '/assets/../server.js', '/assets/app.js', '/package.json', '/.env', '/constructor']) assert.equal((await fetch(base + path)).status, 404, path);
  const page = await fetch(base);
  assert.match(page.headers.get('content-security-policy'), /default-src 'none'.*script-src 'self'.*frame-ancestors 'none'/);
  assert.ok(!(await page.text()).includes(TOKEN));
});

/* ---------- 등록, 수정, 삭제 ---------- */

test('목록에 파일과 표지가 있는지 함께 알려 준다', async () => {
  const { body } = await call('state');
  assert.deepEqual(body.games.map((g) => [g.id, g.hasFiles, g.hasCover]), [['isle', false, false], ['gear', false, false], ['kart', true, true]]);
  assert.ok(!JSON.stringify(body).includes(TOKEN));
});

test('링크로 등록한다', async () => {
  const { status, body } = await call('save', frame({ source: { type: 'link', url: 'https://x.onrender.com' } }));
  assert.equal(status, 200);
  assert.deepEqual(github.games.at(-1), { id: 'newgame', title: '새 게임', genre: '퍼즐', desc: '설명', ready: false, fallback: 'https://x.onrender.com/' });
  assert.equal(github.message, 'Add game newgame (새 게임)');
  assert.equal((await call(`live?${new URLSearchParams(body.check)}`)).body.live, true);
  assert.equal((await call('live?path=games.json&sha=abc')).body.live, false);
});

test('멀티플레이 링크는 url에 적는다', async () => {
  await call('save', frame({ multiplayer: true, source: { type: 'link', url: 'https://x.onrender.com/' } }));
  assert.deepEqual(github.games.at(-1), { id: 'newgame', title: '새 게임', genre: '퍼즐', desc: '설명', multiplayer: true, url: 'https://x.onrender.com/' });
});

test('코드로 등록하고 표지도 넣는다', async () => {
  const { status } = await call('save', frame({ source: { type: 'code' } }, [...code(HTML), { kind: 'cover', data: JPG }]));
  assert.equal(status, 200);
  assert.equal(github.text('games/newgame/index.html'), `${HTML}\n`);
  assert.ok(github.files.has('covers/newgame.jpg'));
  assert.equal(github.games.at(-1).ready, true);
  assert.equal(github.commits.get(github.head).parents.length, 1);
});

test('zip 폴더로 등록한다', async () => {
  const zip = makeZip([{ name: '내 게임/' }, { name: '내 게임/index.html', data: HTML }, { name: '내 게임/소리/bgm.mp3', data: 'mp3', store: true }, { name: '__MACOSX/내 게임/._index.html', data: 'x' }, { name: '내 게임/.env', data: 'KEY=1' }]);
  const { status, body } = await call('save', frame({ source: { type: 'files' } }, [{ kind: 'game', name: 'game.zip', data: zip }]));
  assert.equal(status, 200, body.error);
  assert.deepEqual([...github.files.keys()].filter((p) => p.startsWith('games/newgame/')).sort(), ['games/newgame/index.html', 'games/newgame/소리/bgm.mp3']);
});

test('파일을 새로 올리면 옛 파일은 지워진다', async () => {
  const { body } = await call('save', frame({ mode: 'edit', id: 'kart', title: '카트', genre: '레이싱', desc: '달리기', source: { type: 'files' } }, [{ kind: 'game', name: 'my.html', data: '<!doctype html>v2' }]));
  assert.deepEqual([...github.files.keys()].filter((p) => p.startsWith('games/kart/')), ['games/kart/index.html']);
  assert.equal(github.text('games/kart/index.html'), '<!doctype html>v2\n');
  assert.equal(github.games[2].art, 'kart');
  assert.equal(body.check.path, 'games/kart/index.html');
});

test('링크와 올린 파일을 오갈 수 있다', async () => {
  const edit = { mode: 'edit', id: 'kart', title: '카트', genre: '레이싱', desc: '달리기' };
  await call('save', frame({ ...edit, source: { type: 'link', url: 'https://a.com' } }));
  assert.deepEqual([github.games[2].ready, github.games[2].fallback, github.files.has('games/kart/index.html')], [false, 'https://a.com/', true]);
  await call('save', frame({ ...edit, source: { type: 'stored' } }));
  assert.equal(github.games[2].ready, true);
  assert.equal((await call('save', frame({ ...edit, id: 'gear', source: { type: 'stored' } }))).status, 400);
});

test('멀티플레이로 옮겨도 연결이 유지된다', async () => {
  const edit = (id, multiplayer) => call('save', frame({ mode: 'edit', id, multiplayer, source: { type: 'keep' } }));
  await edit('gear', true);
  assert.equal(github.games[1].url, 'https://claude.ai/a');
  assert.equal(github.games[1].ready, undefined);
  await edit('gear', false);
  assert.deepEqual([github.games[1].fallback, github.games[1].ready, github.games[1].url], ['https://claude.ai/a', false, undefined]);
  await edit('kart', true);
  assert.deepEqual([github.games[2].ready, github.games[2].url], [true, undefined]);
  await edit('isle', false);
  assert.deepEqual([github.games[0].fallback, github.games[0].url], ['https://isle.onrender.com', undefined]);
});

test('준비 중으로 바꿨다가 되돌린다', async () => {
  const edit = (paused) => call('save', frame({ mode: 'edit', id: 'kart', paused, source: { type: 'keep' } }));
  await edit(true);
  assert.equal(github.games[2].paused, true);
  await edit(false);
  assert.equal('paused' in github.games[2], false);
});

test('표지만 빼면 사라진 것을 확인한다', async () => {
  const kart = SMALL.games[2];
  const { body } = await call('save', frame({ mode: 'edit', ...kart, removeCover: true, source: { type: 'keep' } }));
  assert.deepEqual(body.check, { path: 'covers/kart.jpg', sha: 'gone' });
  assert.ok(!github.files.has('covers/kart.jpg'));
  assert.equal((await call(`live?${new URLSearchParams(body.check)}`)).body.live, true);
});

test('바뀐 것이 없으면 커밋하지 않는다', async () => {
  const head = github.head;
  const { body } = await call('save', frame({ mode: 'edit', ...SMALL.games[2], source: { type: 'keep' } }));
  assert.equal(body.check, null);
  assert.equal(github.head, head);
});

test('삭제하면 그 게임의 파일과 표지만 지워진다', async () => {
  const before = new Set(github.files.keys());
  assert.equal((await call('delete', { id: 'kart' })).status, 200);
  assert.deepEqual(github.games.map((g) => g.id), ['isle', 'gear']);
  assert.deepEqual([...before].filter((p) => !github.files.has(p)).sort(), ['covers/kart.jpg', 'games/kart/img/car.png', 'games/kart/index.html']);
  for (const id of ['kart', '', '..', undefined, { a: 1 }]) assert.equal((await call('delete', { id })).status, 404);
});

test('순서를 바꾸고, 목록이 다르면 거절한다', async () => {
  assert.equal((await call('order', { ids: ['kart', 'isle', 'gear'] })).status, 200);
  assert.deepEqual(github.games.map((g) => g.id), ['kart', 'isle', 'gear']);
  for (const ids of [['kart'], ['kart', 'isle', 'isle'], ['kart', 'isle', 'none'], null, 'abc']) assert.equal((await call('order', { ids })).status, 409);
});

test('그사이 다른 커밋이 올라와도 덮어쓰지 않는다', async () => {
  github.conflicts = 1;
  github.onConflict = () => {
    const data = { games: [...github.games, { id: 'outside', title: '밖', genre: '퍼즐', desc: 'x', ready: false }] };
    github.pushOutside('games.json', formatGames(data));
    github.pushOutside('note.txt', 'keep me');
  };
  assert.equal((await call('save', frame({ source: { type: 'code' } }, code(HTML)))).status, 200);
  assert.deepEqual(github.games.map((g) => g.id), ['isle', 'gear', 'kart', 'outside', 'newgame']);
  assert.equal(github.text('note.txt'), 'keep me');
});

test('동시에 저장해도 모두 남는다', async () => {
  const results = await Promise.all(['a1', 'a2', 'a3', 'a4'].map((id) => call('save', frame({ id, source: { type: 'link', url: 'https://a.com' } }))));
  assert.deepEqual(results.map((r) => r.status), [200, 200, 200, 200]);
  assert.deepEqual(github.games.slice(3).map((g) => g.id).sort(), ['a1', 'a2', 'a3', 'a4']);
});

test('GitHub 문제를 알아듣게 알려 주고 열쇠는 드러내지 않는다', async () => {
  for (const [status, word] of [[401, 'GITHUB_TOKEN'], [403, '권한'], [500, '잠시 뒤']]) {
    github.fail = status;
    const { status: got, body } = await call('save', frame({ source: { type: 'link', url: 'https://a.com' } }));
    assert.equal(got, 502);
    assert.match(body.error, new RegExp(word));
    assert.ok(!JSON.stringify(body).includes(TOKEN));
  }
  github.fail = null;
  assert.equal((await call('state')).status, 200);
});

test('잘못된 입력은 저장하지 않고 이유를 알려 준다', async () => {
  const head = github.head;
  const link = { source: { type: 'link', url: 'https://a.com' } };
  const bad = [
    [{ ...link, id: '../x' }], [{ ...link, id: 'A' }], [{ ...link, id: '한글' }], [{ ...link, id: '-a' }], [{ ...link, id: 'a'.repeat(41) }], [{ ...link, id: '' }],
    [{ ...link, title: ' ' }], [{ ...link, genre: '' }], [{ ...link, desc: '' }], [{ ...link, title: 'x'.repeat(61) }],
    [{ source: { type: 'link', url: 'javascript:alert(1)' } }], [{ source: { type: 'link', url: 'abc' } }], [{ source: { type: 'link', url: 'https://claude.ai/chat/abc' } }], [{ source: { type: 'link', url: 'https://a:b@c.com' } }],
    [{}], [{ source: { type: 'keep' } }], [{ source: { type: 'code' } }], [{ source: { type: 'files' } }], [{ source: { type: 'code' } }, code('hello')],
    [link, [{ kind: 'cover', data: 'not a jpg' }]],
    [{ source: { type: 'files' } }, [{ kind: 'game', name: '../../index.html', data: HTML }]],
    [{ source: { type: 'files' } }, [{ kind: 'game', name: 'a.png', data: 'x' }]],
    [{ source: { type: 'files' } }, [{ kind: 'game', name: 'a.html', data: HTML }, { kind: 'game', name: 'b.html', data: HTML }]],
  ];
  for (const [form, parts] of bad) {
    const { status, body } = await call('save', frame(form, parts));
    assert.equal(status, 400, JSON.stringify(form));
    assert.match(body.error, /[가-힣]/);
  }
  assert.equal((await call('save', frame({ ...link, id: 'kart' }))).status, 409);
  assert.equal((await call('save', frame({ ...link, id: 'none', mode: 'edit' }))).status, 404);
  for (const raw of ['', 'null\n', '{}', '{"parts":[{"size":9}]}\nabc', '{"parts":[]}\nabc', '{"parts":[{"size":-1}]}\n']) assert.equal((await call('save', Buffer.from(raw))).status, 400, raw);
  assert.equal(github.head, head);
});

test('열쇠처럼 보이는 글자가 있으면 한 번 더 묻는다', async () => {
  const page = `<!doctype html><script>const k="${'sk-ant-'}${'a1B2'.repeat(10)}"</script>`;
  const first = await call('save', frame({ source: { type: 'code' } }, code(page)));
  assert.equal(first.status, 409);
  assert.deepEqual(first.body.secrets, ['index.html: Claude API 키']);
  assert.ok(!github.files.has('games/newgame/index.html'));
  assert.equal((await call('save', frame({ allowSecrets: true, source: { type: 'code' } }, code(page)))).status, 200);
});

test('너무 큰 파일은 거절하고 서버는 계속 돈다', async () => {
  const { status, body } = await call('save', Buffer.alloc(LIMITS.body + 1, 32)).catch(() => ({ status: 'cut' }));
  assert.ok(status === 413 || status === 'cut', String(status));
  if (body) assert.match(body.error, /30MB/);
  assert.equal((await call('state')).status, 200);
});

test('10MB 게임도 저장된다', async () => {
  const big = Buffer.concat([Buffer.from(HTML), Buffer.alloc(10 * 1024 * 1024, 65)]);
  assert.equal((await call('save', frame({ source: { type: 'files' } }, [{ kind: 'game', name: 'big.html', data: big }]))).status, 200);
  assert.equal(github.blobs.get(github.files.get('games/newgame/index.html')).length, big.length + 1);
});

/* ---------- 규칙 ---------- */

test('지금 games.json을 읽어 다시 써도 그대로다', () => {
  const data = parseGames(LIST);
  assert.equal(formatGames(data), LIST);
  for (const game of data.games) assert.match(game.id, ID_PATTERN);
  const next = saveGame(data.games, { mode: 'edit', ...data.games[7], multiplayer: Boolean(data.games[7].multiplayer), source: { type: 'keep' } });
  assert.deepEqual(next, data.games);
});

test('링크 검사', () => {
  assert.equal(checkLink(' https://claude.ai/public/artifacts/x '), 'https://claude.ai/public/artifacts/x');
  assert.equal(checkLink('https://claude.ai/code/artifact/x'), 'https://claude.ai/code/artifact/x');
  for (const url of ['https://claude.ai/chat/x', 'https://claude.ai/code/session_1', 'data:text/html,x', '//a.com', null]) assert.throws(() => checkLink(url));
});

test('코드 정리', () => {
  assert.equal(wrapHtml('```html\n<!doctype html>a\n```'), '<!doctype html>a\n');
  assert.match(wrapHtml('<canvas></canvas>'), /^<!doctype html>[\s\S]*viewport[\s\S]*<canvas>/);
  assert.match(wrapHtml('<html><body>x'), /^<!doctype html>\n<html>/);
  assert.equal(wrapHtml('\uFEFF<!-- hi -->\n<!DOCTYPE html>x'), '<!-- hi -->\n<!DOCTYPE html>x\n');
  assert.throws(() => wrapHtml('import React from "react"\nexport default () => <canvas/>'), /React/);
});

test('한글 윈도우 압축과 옛 인코딩', () => {
  const name = Buffer.from([0xb0, 0xd4, 0xc0, 0xd3, 0x2e, 0x74, 0x78, 0x74]);
  assert.equal(unzip(makeZip([{ name, data: 'x', flags: 0 }]))[0].name, '게임.txt');
  const old = Buffer.concat([Buffer.from('<html><meta charset="euc-kr">'), Buffer.from([0xb0, 0xd4])]);
  assert.deepEqual(gameFiles([{ name: 'index.html', data: old }]).get('index.html'), old);
});

test('위험하거나 깨진 압축은 거절한다', () => {
  const open = (entries) => gameFiles([{ name: 'a.zip', data: Array.isArray(entries) ? makeZip(entries) : entries }]);
  for (const name of ['../x.html', 'a/../../x.html', '/etc/x', 'a\\..\\..\\x', 'a//b', 'x\u0000.html']) assert.throws(() => open([{ name: 'index.html', data: HTML }, { name, data: 'x' }]), /쓸 수 없는/, name);
  assert.throws(() => open([{ name: 'index.html', data: HTML, flags: 0x801 }]), /암호/);
  assert.throws(() => open([{ name: 'index.html', data: 'a'.repeat(5000), size: 10 }]), /압축/);
  assert.throws(() => open([{ name: 'index.html', data: HTML, size: LIMITS.file + 1 }]), /큽니다/);
  assert.throws(() => open(Array.from({ length: LIMITS.files + 1 }, (_, i) => ({ name: `${i}.txt`, data: '' }))), /많습니다/);
  for (const data of [Buffer.from('hello'), Buffer.alloc(0), Buffer.alloc(100), makeZip([{ name: 'index.html', data: HTML }]).subarray(0, 60)]) assert.throws(() => open(data), /압축/);
  const random = makeZip([{ name: 'index.html', data: HTML.repeat(9) }]);
  for (let i = 0; i < random.length; i++) {
    const broken = Buffer.from(random);
    broken[i] ^= 0xff;
    try { open(broken); } catch (error) { assert.equal(error.constructor.name, 'UserError', `${i}: ${error.stack}`); }
  }
});

test('진짜 zip 프로그램으로 만든 파일을 연다', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'zip-'));
  t.after(() => rmSync(dir, { recursive: true }));
  mkdirSync(join(dir, 'game/img'), { recursive: true });
  writeFileSync(join(dir, 'game/index.html'), HTML);
  writeFileSync(join(dir, 'game/img/빈 파일.txt'), '');
  writeFileSync(join(dir, 'game/img/a.bin'), Buffer.alloc(200_000, 7));
  execFileSync('python3', ['-I', '-c', 'import shutil,sys; shutil.make_archive(sys.argv[1], "zip", sys.argv[2], "game")', join(dir, 'out'), dir]);
  const files = gameFiles([{ name: 'out.zip', data: readFileSync(join(dir, 'out.zip')) }]);
  assert.deepEqual([...files.keys()].sort(), ['img/a.bin', 'img/빈 파일.txt', 'index.html']);
  assert.equal(files.get('img/a.bin').length, 200_000);
});

test('모델 데이터 속 글자는 열쇠로 보지 않는다', () => {
  const inside = 'AAAAAEAKIAMAADAAIAMAACAD4BJAAdABwAJAAcACUA';
  assert.deepEqual(findSecrets(new Map([['a.json', Buffer.from(`"data:base64,${inside}"`)]])), []);
  assert.deepEqual(findSecrets(new Map([['a.js', Buffer.from(`k='AKIA${'A1'.repeat(8)}'`)]])), ['a.js: AWS 키']);
});
