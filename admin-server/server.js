// 게임 허브 관리자 서버.
// 화면(public/)을 보여 주고, 로그인한 사람의 요청만 GitHub 저장소에 커밋합니다.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { Auth } from './auth.js';
import { UserError, deleteGame, formatGames, parseGames, reorderGames, saveGame } from './games.js';
import { GitHub } from './github.js';
import { LIMITS, checkCover, findSecrets, gameFiles, readFrame, wrapHtml } from './upload.js';

const MIN_PASSWORD = 10;
const sha256 = (data) => createHash('sha256').update(data).digest('hex');

const TYPES = {
  html: 'text/html; charset=utf-8',
  js: 'text/javascript; charset=utf-8',
  css: 'text/css; charset=utf-8',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
};

// 보여 줄 파일을 켤 때 모두 읽어 둡니다. 목록에 없는 경로는 열리지 않습니다.
// 글꼴과 기본 표지 그림은 허브의 assets 폴더 것을 함께 씁니다.
function loadPages() {
  const pages = new Map();
  const add = (path, file) => {
    const ext = file.pathname.split('.').pop();
    pages.set(path, { type: TYPES[ext], body: readFileSync(file), cache: ext === 'woff2' ? 'public, max-age=31536000, immutable' : 'no-cache' });
  };
  add('/', new URL('./public/index.html', import.meta.url));
  for (const name of ['admin.js', 'admin.css']) add(`/${name}`, new URL(`./public/${name}`, import.meta.url));

  const assets = new URL('../assets/', import.meta.url);
  if (existsSync(assets)) {
    const names = ['covers.js', 'covers.css', 'favicon.svg', 'fonts/wanted-sans.css'];
    for (const name of readdirSync(new URL('fonts/woff2/', assets))) names.push(`fonts/woff2/${name}`);
    for (const name of names) add(`/assets/${name}`, new URL(name, assets));
  }
  return pages;
}

async function readBody(req, limit) {
  const tooBig = () => new UserError(`파일이 너무 큽니다. 한 번에 ${Math.floor(limit / 1024 / 1024) || 1}MB까지 올릴 수 있습니다.`, 413);
  if (Number(req.headers['content-length']) > limit) throw tooBig();
  const chunks = [];
  let size = 0;
  for await (const chunk of req.iterator({ destroyOnReturn: false })) {
    size += chunk.length;
    if (size > limit) throw tooBig();
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function readJson(req) {
  try {
    return JSON.parse((await readBody(req, 100_000)).toString('utf8'));
  } catch (error) {
    throw error instanceof UserError ? error : new UserError('요청을 읽을 수 없습니다.');
  }
}

// Render에 넣은 값을 읽고, 빠졌거나 잘못 들어간 것을 알려 줍니다.
// 안내는 로그인 전에도 보이므로 넣은 이름이나 값은 절대 싣지 않습니다.
function readSetup(env) {
  const looksLikeToken = (text) => /^\s*(github_pat_|gh[pousr]_)\w{10,}/i.test(text ?? '');
  const read = (name) => {
    const same = Object.keys(env).filter((key) => key.trim().toUpperCase().replace(/[-.\s]+/g, '_') === name);
    const key = [name, ...same].find((item) => env[item]?.trim());
    return { value: env[key]?.trim(), empty: !key && same.length > 0 };
  };
  const EMPTY = '이름은 있는데 Value 칸이 비어 있습니다. 값을 넣고 다시 저장해 주세요';
  const setup = [];

  const token = read('GITHUB_TOKEN');
  if (!token.value) {
    let why = '저장소를 고칠 수 있는 GitHub 열쇠';
    if (token.empty) why = EMPTY;
    else if (Object.keys(env).some(looksLikeToken)) why = '토큰이 Key 칸에 들어 있습니다. Key 칸에는 GITHUB_TOKEN, Value 칸에는 토큰을 넣어 주세요';
    else if (Object.values(env).some(looksLikeToken)) why = '토큰이 다른 이름의 칸에 들어 있습니다. Key 칸의 이름을 GITHUB_TOKEN으로 고쳐 주세요';
    setup.push({ key: 'GITHUB_TOKEN', why });
  }

  const password = read('ADMIN_PASSWORD');
  if (!password.value) setup.push({ key: 'ADMIN_PASSWORD', why: password.empty ? EMPTY : `관리자 비밀번호 (${MIN_PASSWORD}자 이상)` });
  else if (password.value.length < MIN_PASSWORD) setup.push({ key: 'ADMIN_PASSWORD', why: `비밀번호가 짧습니다. ${MIN_PASSWORD}자 이상으로 바꿔 주세요` });

  if (!/^[\w.-]+\/[\w.-]+$/.test(env.GITHUB_REPO ?? '')) setup.push({ key: 'GITHUB_REPO', why: '저장소 이름이 아닙니다. 계정이름/저장소이름 모양으로 되돌려 주세요' });
  return { setup, GITHUB_TOKEN: token.value, ADMIN_PASSWORD: password.value };
}

export function createAdmin(env) {
  const hub = (env.HUB_URL ?? '').replace(/\/+$/, '');
  const { setup, ...secrets } = readSetup(env);
  env = { ...env, ...secrets };

  const secure = env.INSECURE_COOKIE !== '1';
  const auth = setup.length ? null : new Auth({ password: env.ADMIN_PASSWORD, secret: env.GITHUB_TOKEN, secure });
  const github = setup.length ? null : new GitHub({
    token: env.GITHUB_TOKEN,
    repo: env.GITHUB_REPO,
    branch: env.GITHUB_BRANCH || 'main',
    api: env.GITHUB_API,
  });

  const csp = [
    "default-src 'none'",
    "script-src 'self'",
    "style-src 'self'",
    "font-src 'self'",
    `img-src 'self' blob: ${hub}`,
    "connect-src 'self'",
    "form-action 'self'",
    "base-uri 'none'",
    "frame-ancestors 'none'",
  ].join('; ');
  const pages = loadPages();

  const filesOf = (state, id) => [...state.files.keys()].filter((path) => path.startsWith(`games/${id}/`));

  // 커밋한 내용이 사이트에 올라왔는지 확인할 파일 하나를 고릅니다. 가장 작은 파일로 충분합니다.
  const proof = (changed, write) => {
    const [path] = changed.filter((item) => write.has(item)).sort((a, b) => write.get(a).length - write.get(b).length);
    if (path) return { path, sha: sha256(write.get(path)) };
    return changed.length ? { path: changed[0], sha: 'gone' } : null;
  };

  async function change(build) {
    let last;
    const result = await github.commit((state) => (last = build(state)));
    return { ok: true, check: proof(result.changed, last.write), commit: result.sha };
  }

  const routes = {
    'GET /api/state': async () => {
      const state = await github.read();
      const { games } = parseGames(state.gamesJson);
      return {
        hub,
        games: games.map((game) => ({
          ...game,
          hasFiles: state.files.has(`games/${game.id}/index.html`),
          hasCover: state.files.has(`covers/${game.id}.jpg`),
        })),
      };
    },

    'POST /api/save': async (req) => {
      const { form, parts } = readFrame(await readBody(req, LIMITS.body));
      const upload = new Map();
      if (form.source?.type === 'code') {
        const code = parts.find((part) => part.kind === 'code');
        upload.set('index.html', Buffer.from(wrapHtml(code ? code.data.toString('utf8') : '')));
        form.source = { type: 'files' };
      } else if (form.source?.type === 'files') {
        for (const [path, data] of gameFiles(parts.filter((part) => part.kind === 'game'))) upload.set(path, data);
      }
      const coverPart = parts.find((part) => part.kind === 'cover');
      const cover = coverPart && checkCover(coverPart.data);

      const secrets = form.allowSecrets === true ? [] : findSecrets(upload);
      if (secrets.length) throw new UserError('공개되면 안 되는 열쇠처럼 보이는 글자가 있습니다.', 409, { secrets });

      return change((state) => {
        const data = parseGames(state.gamesJson);
        const old = filesOf(state, form.id);
        if (form.mode === 'new' && old.length) throw new UserError(`games/${form.id} 폴더가 이미 있습니다. 폴더명을 바꿔 주세요.`, 409);
        data.games = saveGame(data.games, form, { hasStoredFiles: old.includes(`games/${form.id}/index.html`) });

        const write = new Map([['games.json', Buffer.from(formatGames(data))]]);
        for (const [path, content] of upload) write.set(`games/${form.id}/${path}`, content);
        if (cover) write.set(`covers/${form.id}.jpg`, cover);
        const remove = upload.size ? old : [];
        if (form.removeCover === true && !cover) remove.push(`covers/${form.id}.jpg`);
        const title = data.games.find((game) => game.id === form.id).title;
        return { message: `${form.mode === 'new' ? 'Add' : 'Update'} game ${form.id} (${title})`, write, remove };
      });
    },

    'POST /api/delete': async (req) => {
      const { id } = await readJson(req);
      return change((state) => {
        const data = parseGames(state.gamesJson);
        data.games = deleteGame(data.games, id);
        return {
          message: `Remove game ${id}`,
          write: new Map([['games.json', Buffer.from(formatGames(data))]]),
          remove: [...filesOf(state, id), `covers/${id}.jpg`],
        };
      });
    },

    'POST /api/order': async (req) => {
      const { ids } = await readJson(req);
      return change((state) => {
        const data = parseGames(state.gamesJson);
        data.games = reorderGames(data.games, ids);
        return { message: 'Reorder games', write: new Map([['games.json', Buffer.from(formatGames(data))]]) };
      });
    },

    // 허브에 새 내용이 올라왔는지 확인
    'GET /api/live': async (req, url) => {
      const path = url.searchParams.get('path') ?? '';
      const sha = url.searchParams.get('sha') ?? '';
      if (!/^(games\.json|(games|covers)\/[^?#]+)$/.test(path) || path.includes('..') || !hub) return { live: false };
      try {
        const target = `${hub}/${path.split('/').map(encodeURIComponent).join('/')}?v=${Date.now()}`;
        const response = await fetch(target, { cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(15_000) });
        const body = Buffer.from(await response.arrayBuffer());
        return { live: sha === 'gone' ? response.status === 404 : response.ok && sha256(body) === sha };
      } catch {
        return { live: false };
      }
    },
  };

  async function handle(req, res) {
    const url = new URL(req.url, 'http://admin');
    const send = (status, body, headers = {}) => {
      res.writeHead(status, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
        'Content-Security-Policy': csp,
        'Referrer-Policy': 'same-origin',
        'X-Content-Type-Options': 'nosniff',
        'X-Robots-Tag': 'noindex, nofollow',
        ...(secure && { 'Strict-Transport-Security': 'max-age=31536000' }),
        ...headers,
      });
      res.end(req.method === 'HEAD' ? undefined : Buffer.isBuffer(body) ? body : JSON.stringify(body));
    };

    if (req.method === 'GET' || req.method === 'HEAD') {
      if (url.pathname === '/healthz') return send(200, { ok: true });
      const page = pages.get(url.pathname);
      if (page) return send(200, page.body, { 'Content-Type': page.type, 'Cache-Control': page.cache });
    }
    if (!url.pathname.startsWith('/api/')) return send(404, { error: '없는 주소입니다.' });

    try {
      const signedIn = Boolean(auth?.valid(req.headers.cookie));
      if (req.method === 'GET' && url.pathname === '/api/session') return send(200, { signedIn, setup, hub });
      if (setup.length) throw new UserError('서버 설정이 아직 끝나지 않았습니다.', 503);

      // 다른 사이트에서 보낸 요청은 받지 않습니다.
      if (req.method === 'POST' && (req.headers['x-hub-admin'] !== '1' || (req.headers['sec-fetch-site'] ?? 'same-origin') !== 'same-origin')) {
        throw new UserError('이 페이지에서 보낸 요청이 아닙니다.', 403);
      }
      if (req.method === 'POST' && url.pathname === '/api/login') {
        const { password } = await readJson(req);
        const visitor = req.headers['cf-connecting-ip'] ?? req.socket.remoteAddress ?? '';
        const result = auth.check(password, visitor);
        if (result === 'locked') throw new UserError('비밀번호를 여러 번 틀려 잠겼습니다. 15분 뒤 다시 해 주세요.', 429);
        if (result === 'wrong') throw new UserError('비밀번호가 맞지 않습니다.', 401);
        return send(200, { ok: true }, { 'Set-Cookie': auth.issue() });
      }
      if (!signedIn) throw new UserError('다시 로그인해 주세요.', 401);
      if (req.method === 'POST' && url.pathname === '/api/logout') return send(200, { ok: true }, { 'Set-Cookie': auth.clear() });

      const route = `${req.method} ${url.pathname}`;
      if (!Object.hasOwn(routes, route)) throw new UserError('없는 주소입니다.', 404);
      send(200, await routes[route](req, url));
    } catch (error) {
      if (!(error instanceof UserError)) console.error(error);
      const known = error instanceof UserError;
      // 본문을 다 읽지 않고 거절했으면 연결을 닫습니다.
      const headers = req.complete ? {} : { Connection: 'close' };
      send(known ? error.status : 500, { error: known ? error.message : '서버에서 문제가 생겼습니다. 잠시 뒤 다시 해 주세요.', ...(known && error.extra) }, headers);
    }
  }

  return createServer(handle);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const port = Number(process.env.PORT) || 10000;
  createAdmin(process.env).listen(port, '0.0.0.0', () => console.log(`admin server on ${port}`));
}
