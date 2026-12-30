// games.json 내용을 고치는 규칙. 네트워크나 파일은 다루지 않습니다.

export class UserError extends Error {
  constructor(message, status = 400, extra = {}) {
    super(message);
    this.status = status;
    this.extra = extra;
  }
}

export const ID_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
const KEY_ORDER = ['id', 'title', 'genre', 'desc', 'multiplayer', 'url', 'ready', 'fallback', 'art', 'paused'];

function text(value, label, max, required = true) {
  const clean = String(value ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (required && !clean) throw new UserError(`${label}을(를) 적어 주세요.`);
  if (clean.length > max) throw new UserError(`${label}은(는) ${max}자까지 적을 수 있습니다.`);
  return clean;
}

export function checkLink(value) {
  let url;
  try {
    url = new URL(String(value ?? '').trim());
  } catch {
    throw new UserError('링크 주소가 올바르지 않습니다. https://로 시작하는 주소를 넣어 주세요.');
  }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') {
    throw new UserError('https://로 시작하는 주소를 넣어 주세요.');
  }
  if (url.username || url.password) throw new UserError('아이디나 비밀번호가 들어간 주소는 쓸 수 없습니다.');
  if (url.hostname === 'claude.ai' && /^\/(chat|project|code\/session)/.test(url.pathname)) {
    throw new UserError('대화 주소입니다. 게임 화면의 공유 버튼에서 복사한 주소를 넣어 주세요.');
  }
  return url.href;
}

function tidy(game) {
  const out = {};
  for (const key of KEY_ORDER) if (game[key] !== undefined) out[key] = game[key];
  for (const key of Object.keys(game)) if (!(key in out) && game[key] !== undefined) out[key] = game[key];
  return out;
}

function setLink(game, link) {
  if (game.multiplayer) {
    game.url = link;
    delete game.fallback;
    delete game.ready;
  } else {
    game.fallback = link;
    game.ready = false;
    delete game.url;
  }
}

function setFile(game) {
  game.ready = true;
  delete game.url;
}

// 멀티플레이는 url, 나머지는 fallback에 링크를 적는 약속이라 구역을 옮기면 자리도 옮깁니다.
function setMultiplayer(game, on) {
  if (Boolean(game.multiplayer) === on) return;
  const link = game.url ?? (game.ready === true ? null : game.fallback);
  if (on) game.multiplayer = true;
  else delete game.multiplayer;
  if (link) setLink(game, link);
}

// form.source.type: keep(그대로) | link | files(새로 올린 파일) | stored(전에 올린 파일)
export function saveGame(games, form, { hasStoredFiles = false } = {}) {
  const isNew = form.mode === 'new';
  const id = String(form.id ?? '');
  if (!ID_PATTERN.test(id)) throw new UserError('폴더명은 영어 소문자, 숫자, -만 써서 40자 안으로 적어 주세요.');

  const index = games.findIndex((game) => game.id === id);
  if (isNew && index >= 0) throw new UserError(`폴더명 ${id}은(는) 이미 쓰고 있습니다. 다른 이름으로 바꿔 주세요.`, 409);
  if (!isNew && index < 0) throw new UserError('그 게임이 목록에 없습니다. 목록을 새로 불러와 주세요.', 404);

  const game = isNew ? { id } : { ...games[index] };
  game.title = text(form.title, '게임 이름', 60);
  game.genre = text(form.genre, '장르', 20);
  game.desc = text(form.desc, '한 줄 설명', 120);
  setMultiplayer(game, form.multiplayer === true);

  const type = form.source?.type;
  if (type === 'link') setLink(game, checkLink(form.source.url));
  else if (type === 'files') setFile(game);
  else if (type === 'stored') {
    if (!hasStoredFiles) throw new UserError('전에 올린 파일이 없습니다.');
    setFile(game);
  } else if (type !== 'keep' || isNew) throw new UserError('게임을 넣는 방법을 골라 주세요.');

  if (form.paused === true) game.paused = true;
  else delete game.paused;

  const next = [...games];
  if (isNew) next.push(tidy(game));
  else next[index] = tidy(game);
  return next;
}

export function deleteGame(games, id) {
  if (!games.some((game) => game.id === id)) throw new UserError('그 게임은 이미 목록에 없습니다.', 404);
  return games.filter((game) => game.id !== id);
}

export function reorderGames(games, ids) {
  const byId = new Map(games.map((game) => [game.id, game]));
  const same = Array.isArray(ids) && ids.length === games.length && new Set(ids).size === ids.length && ids.every((id) => byId.has(id));
  if (!same) throw new UserError('그사이 목록이 바뀌었습니다. 목록을 새로 불러온 뒤 다시 해 주세요.', 409);
  return ids.map((id) => byId.get(id));
}

export function parseGames(source) {
  let data;
  try {
    data = JSON.parse(source);
  } catch (error) {
    throw new UserError(`games.json에 오류가 있어 열 수 없습니다: ${error.message}`, 500);
  }
  if (!Array.isArray(data.games)) throw new UserError('games.json에 games 목록이 없습니다.', 500);
  return data;
}

export const formatGames = (data) => `${JSON.stringify(data, null, 2)}\n`;
