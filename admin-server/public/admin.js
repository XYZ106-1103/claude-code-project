const { coverArt } = await import('/assets/covers.js').catch(() => ({ coverArt: () => ({ tone: 'slate', svg: '' }) }));

const $ = (id) => document.getElementById(id);
const PC_ONLY = ' (PC 전용)';
const MAX_UPLOAD = 29 * 1024 * 1024;

const wait = (ms) => new Promise((done) => setTimeout(done, ms));

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

let hub = '';
let games = null;

/* ---------- 서버와 통신 ---------- */

class ApiError extends Error {
  constructor(status, body) {
    super(body?.error ?? (status
      ? '서버가 깨어나는 중입니다. 1분쯤 뒤에 다시 눌러 주세요.'
      : '서버에 연결하지 못했습니다. 인터넷 연결을 확인하고 다시 눌러 주세요.'));
    this.status = body ? status : 0;
    this.body = body ?? {};
  }
}

// 파일을 올릴 때 진행률이 필요해서 XMLHttpRequest를 씁니다.
function api(method, path, body, onProgress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open(method, `/api/${path}`);
    xhr.timeout = 180_000;
    if (method === 'POST') xhr.setRequestHeader('X-Hub-Admin', '1');
    if (onProgress) xhr.upload.addEventListener('progress', (e) => { if (e.lengthComputable) onProgress(e.loaded / e.total); });
    xhr.addEventListener('load', () => {
      let data = null;
      try { data = JSON.parse(xhr.responseText); } catch { /* 서버가 깨어나는 동안에는 안내 페이지가 옵니다. */ }
      if (xhr.status === 200 && data) resolve(data);
      else {
        const error = new ApiError(xhr.status, data);
        if (error.status === 401 && path !== 'login') showLogin();
        reject(error);
      }
    });
    for (const type of ['error', 'timeout', 'abort']) xhr.addEventListener(type, () => reject(new ApiError(0, null)));
    xhr.send(body instanceof Blob || body === undefined ? body : JSON.stringify(body));
  });
}

function showError(node, message) {
  node.textContent = message ?? '';
  node.hidden = !message;
}

// 확인 창. 확인을 누르면 true.
function ask({ title, text, list = [], yes, danger = false }) {
  const dialog = $('ask');
  $('ask-title').textContent = title;
  $('ask-text').textContent = text;
  $('ask-list').replaceChildren(...list.map((item) => el('li', '', item)));
  $('ask-list').hidden = !list.length;
  $('ask-yes').textContent = yes;
  $('ask-yes').className = `button button-main${danger ? ' button-danger' : ''}`;
  dialog.returnValue = 'no';
  dialog.showModal();
  $('ask-no').focus();
  return new Promise((done) => {
    dialog.addEventListener('close', () => done(dialog.returnValue === 'yes'), { once: true });
  });
}

/* ---------- 사이트에 반영되었는지 확인 ---------- */

let watching = 0;

function showBanner(text, state) {
  const busy = state === 'busy';
  $('banner').className = `banner${busy ? ' is-busy' : ''}`;
  $('banner-text').textContent = text;
  $('banner-link').hidden = state !== 'done';
  $('banner-close').hidden = busy;
  $('banner').hidden = false;
}

async function watchDeploy(check, what) {
  const id = ++watching;
  if (!check) return showBanner('바뀐 내용이 없습니다.', 'info');
  showBanner(`${what} 사이트에 반영하는 중입니다.`, 'busy');
  const query = new URLSearchParams(check);
  const until = Date.now() + 4 * 60_000;
  while (Date.now() < until) {
    await wait(4000);
    if (id !== watching) return;
    const { live } = await api('GET', `live?${query}`).catch(() => ({}));
    if (id !== watching) return;
    if (live) return showBanner(`${what} 사이트에 반영했습니다.`, 'done');
  }
  showBanner(`${what} 저장했지만 사이트에는 아직 보이지 않습니다. 몇 분 뒤 허브를 새로고침해 주세요.`, 'done');
}

$('banner-close').addEventListener('click', () => { $('banner').hidden = true; });

/* ---------- 화면 바꾸기 ---------- */

function showOnly(id) {
  for (const name of ['loading', 'setup', 'login', 'app']) $(name).hidden = name !== id;
}

function showLogin() {
  showOnly('login');
  $('password').value = '';
  $('password').focus();
}

async function loadGames() {
  const state = await api('GET', 'state');
  games = state.games;
  hub = state.hub;
  $('hub-link').href = `${hub}/`;
  $('banner-link').href = `${hub}/`;
}

async function enter() {
  showOnly('loading');
  try {
    await loadGames();
    showOnly('app');
    route();
  } catch (error) {
    if (error.status === 401) return;
    showOnly('loading');
    $('loading').textContent = error.message;
  }
}

async function start() {
  try {
    const session = await api('GET', 'session');
    if (session.setup.length) {
      $('setup-list').replaceChildren(...session.setup.map(({ key, why }) => {
        const item = el('div');
        item.append(el('dt', '', key), el('dd', '', why));
        return item;
      }));
      showOnly('setup');
    } else if (session.signedIn) await enter();
    else showLogin();
  } catch (error) {
    showOnly('loading');
    $('loading').textContent = error.message;
  }
}

$('setup-retry').addEventListener('click', start);

$('login-form').addEventListener('submit', async (e) => {
  e.preventDefault();
  const button = e.submitter ?? e.target.querySelector('button');
  button.disabled = true;
  showError($('login-error'));
  try {
    await api('POST', 'login', { password: $('password').value });
    // 쓰던 내용이 있으면 그대로 이어서 하게 둡니다.
    if (games && !$('edit-view').hidden) showOnly('app');
    else await enter();
  } catch (error) {
    showError($('login-error'), error.message);
  }
  button.disabled = false;
});

$('logout').addEventListener('click', async () => {
  await api('POST', 'logout').catch(() => {});
  games = null;
  location.replace('/');
});

// 주소의 # 뒤로 화면을 정해서 폰의 뒤로 가기 단추가 그대로 통합니다.
let shownHash = '';

async function route() {
  if (!games) return;
  const hash = location.hash;
  if (hash === shownHash && !$('edit-view').hidden) return;

  if (!$('edit-view').hidden && form.dirty) {
    history.pushState(null, '', shownHash);
    const leave = await ask({ title: '쓰던 내용을 버릴까요?', text: '아직 저장하지 않았습니다.', yes: '버리고 나가기', danger: true });
    if (!leave) return;
    form.dirty = false;
    location.hash = hash;
    if (location.hash === shownHash) route();
    return;
  }

  shownHash = hash;
  const edit = hash.match(/^#edit\/(.+)$/);
  const game = edit && games.find((item) => item.id === decodeURIComponent(edit[1]));
  const isForm = hash === '#new' || Boolean(game);
  $('list-view').hidden = isForm;
  $('edit-view').hidden = !isForm;
  if (isForm) {
    // 지난 저장 알림은 다음 작업을 시작할 때 치웁니다. 목록으로 돌아올 때는 방금 띄운 알림이라 남겨 둡니다.
    if (!$('banner').classList.contains('is-busy')) $('banner').hidden = true;
    openForm(game ?? null);
  } else showList();
  scrollTo(0, 0);
}

addEventListener('hashchange', route);
addEventListener('popstate', route);
addEventListener('beforeunload', (e) => { if (form.dirty || form.saving) e.preventDefault(); });

function goToList() {
  form.dirty = false;
  if (location.hash) location.hash = '';
  else route();
}

/* ---------- 표지 ---------- */

function makeCover(game, photo) {
  const art = coverArt(game);
  const cover = el('div', `cover tone-${art.tone}`);
  // 보안 정책(CSP)이 style 속성을 막으므로 스크립트로 옮겨 넣습니다.
  cover.innerHTML = art.svg.replaceAll(' style="', ' data-style="');
  for (const node of cover.querySelectorAll('[data-style]')) node.style.cssText = node.dataset.style;
  const title = el('span', 'cover-title', game.title);
  title.classList.toggle('is-long', game.title.length > 11);
  cover.append(title);
  if (photo) {
    const img = el('img', 'is-loaded');
    img.alt = '';
    img.src = photo;
    img.addEventListener('load', () => cover.classList.add('has-photo'));
    img.addEventListener('error', () => img.remove());
    cover.append(img);
  }
  return cover;
}

// 방금 올린 표지는 사이트에 반영되기 전까지 고른 사진을 그대로 보여 줍니다.
const freshPhotos = new Map();

function savedPhoto(game) {
  if (!game.hasCover) return null;
  return freshPhotos.get(game.id) ?? `${hub}/covers/${encodeURIComponent(game.id)}.jpg`;
}

/* ---------- 목록 ---------- */

function linkOf(game) {
  if (game.ready === true && !game.url) return { file: true };
  const href = game.url ?? game.fallback;
  return href ? { href } : null;
}

function describe(game) {
  const link = linkOf(game);
  if (!link) return '연결 없음';
  if (link.file) return '허브에 올린 파일';
  try {
    return new URL(link.href).hostname;
  } catch {
    return link.href;
  }
}

const ARROWS = {
  top: ['맨 위로', 'M3 3h10M8 14V6.5M4.5 9.5 8 6l3.5 3.5'],
  up: ['위로', 'M8 13V3.5M4 7.5l4-4 4 4'],
  down: ['아래로', 'M8 3v9.5M4 8.5l4 4 4-4'],
};

let order = null;

function showList() {
  const list = order ?? games;
  for (const [name, wanted] of [['multi', true], ['solo', false]]) {
    const group = list.filter((game) => Boolean(game.multiplayer) === wanted);
    $(`${name}-count`).textContent = group.length;
    $(`${name}-rows`).replaceChildren(...group.map((game, i) => makeRow(game, i, group)));
    if (!group.length) $(`${name}-rows`).append(el('li', 'empty', '아직 없습니다.'));
  }
  $('list-tools').hidden = Boolean(order);
  $('order-tools').hidden = !order;
}

function makeRow(game, index, group) {
  const row = el('li', 'row');
  const main = el(order ? 'div' : 'a');
  if (!order) main.href = `#edit/${encodeURIComponent(game.id)}`;
  const info = el('div');
  const meta = el('small');
  meta.append(el('span', '', game.genre));
  if (!order) meta.append(el('span', '', describe(game)));
  if (game.paused || !linkOf(game)) meta.append(el('span', 'is-paused', '준비 중'));
  info.append(el('b', '', game.title), meta);
  main.append(makeCover(game, savedPhoto(game)), info);
  row.append(main);

  if (order) {
    for (const [move, [label, path]] of Object.entries(ARROWS)) {
      const button = el('button', 'icon');
      button.type = 'button';
      button.dataset.move = move;
      button.setAttribute('aria-label', `${game.title} ${label}`);
      button.innerHTML = `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${path}"/></svg>`;
      button.disabled = move === 'down' ? index === group.length - 1 : index === 0;
      button.addEventListener('click', () => moveGame(game, index, move));
      row.append(button);
    }
  }
  return row;
}

function moveGame(game, index, move) {
  const same = (item) => Boolean(item.multiplayer) === Boolean(game.multiplayer);
  const group = order.filter(same);
  group.splice(index, 1);
  const to = move === 'top' ? 0 : index + (move === 'up' ? -1 : 1);
  group.splice(to, 0, game);
  const others = order.filter((item) => !same(item));
  order = game.multiplayer ? [...group, ...others] : [...others, ...group];
  showList();
  const row = $(game.multiplayer ? 'multi-rows' : 'solo-rows').children[to];
  (row.querySelector(`[data-move="${move}"]:enabled`) ?? row.querySelector('button:enabled'))?.focus();
}

$('order-start').addEventListener('click', () => {
  order = [...games.filter((game) => game.multiplayer), ...games.filter((game) => !game.multiplayer)];
  showList();
  $('order-save').focus();
});

$('order-cancel').addEventListener('click', () => {
  order = null;
  showError($('list-error'));
  showList();
});

$('order-save').addEventListener('click', async () => {
  const button = $('order-save');
  button.disabled = true;
  showError($('list-error'));
  try {
    const result = await api('POST', 'order', { ids: order.map((game) => game.id) });
    games = order;
    order = null;
    showList();
    watchDeploy(result.check, '바꾼 순서를');
  } catch (error) {
    showError($('list-error'), error.message);
    if (error.status === 409) {
      order = null;
      await loadGames().catch(() => {});
      showList();
    }
  }
  button.disabled = false;
});

/* ---------- 등록과 수정 ---------- */

const form = { game: null, dirty: false, saving: false, files: [], photo: null, photoUrl: null, removeCover: false, autoTitle: '', autoId: '' };

const sourceType = () => document.querySelector('[name="source"]:checked')?.value;

function openForm(game) {
  if (form.photoUrl && ![...freshPhotos.values()].includes(form.photoUrl)) URL.revokeObjectURL(form.photoUrl);
  Object.assign(form, { game, dirty: false, files: [], photo: null, photoUrl: null, removeCover: false, autoTitle: '', autoId: '' });
  $('edit-form').reset();
  showError($('edit-error'));

  $('edit-title').textContent = game ? '게임 수정' : '새 게임 등록';
  $('save').textContent = game ? '저장' : '등록';
  $('delete').hidden = !game;
  $('id-field').hidden = Boolean(game);
  $('id-field').open = false;

  const link = game && linkOf(game);
  const show = { keep: Boolean(game), link: true, code: true, files: true, stored: Boolean(game?.hasFiles && !link?.file) };
  for (const label of $('choices').children) label.hidden = !show[label.dataset.type];
  document.querySelector(`[name="source"][value="${game ? 'keep' : 'link'}"]`).checked = true;
  $('keep-text').textContent = !game ? ''
    : !link ? '아직 연결된 게임이 없습니다. 링크, 코드, 파일 가운데 하나로 넣어 주세요.'
      : link.file ? '허브에 올린 게임 파일로 열립니다.' : `${link.href} 주소로 열립니다.`;

  const desc = game?.desc ?? '';
  $('title').value = game?.title ?? '';
  $('genre').value = game?.genre ?? '';
  $('pc-only').checked = desc.endsWith(PC_ONLY);
  $('desc').value = desc.endsWith(PC_ONLY) ? desc.slice(0, -PC_ONLY.length) : desc;
  $('multiplayer').checked = Boolean(game?.multiplayer);
  $('paused').checked = Boolean(game?.paused);
  $('files-text').textContent = 'html 파일 하나, 또는 게임 폴더를 압축한 zip 파일';

  $('genre-chips').replaceChildren(...[...new Set(games.map((item) => item.genre))].map((genre) => {
    const chip = el('button', '', genre);
    chip.type = 'button';
    chip.addEventListener('click', () => {
      $('genre').value = genre;
      form.dirty = true;
      refresh();
    });
    return chip;
  }));
  refresh();
  $('edit-title').focus({ preventScroll: true });
}

function linkHint(value) {
  let url;
  try { url = new URL(value); } catch { return '게임을 열 때 쓰는 주소를 그대로 붙여 넣으면 됩니다.'; }
  if (/(^|\.)claude\.(ai|site)$/.test(url.hostname)) return 'claude.ai 게임은 공개로 공유한 주소여야 다른 사람도 열 수 있습니다. 로그인하지 않은 창에서 열리는지 확인해 주세요.';
  if (url.hostname.endsWith('.onrender.com')) return '카드에 "첫 접속은 1분쯤 걸려요" 안내가 저절로 붙습니다.';
  return '';
}

const slug = (value) => value.normalize('NFKD').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 30).replace(/-+$/, '');

function suggestId() {
  let base = slug($('title').value);
  if (base.length < 3 || !/[a-z]/.test(base)) {
    const file = form.files.length === 1 ? slug(form.files[0].name.replace(/\.[^.]+$/, '')) : '';
    base = file.length > 2 && file !== 'index' && /[a-z]/.test(file) ? file : 'game';
  }
  const taken = new Set(games.map((game) => game.id));
  if (base !== 'game' && !taken.has(base)) return base;
  for (let n = base === 'game' ? 1 : 2; ; n++) if (!taken.has(`${base}-${n}`)) return `${base}-${n}`;
}

// 입력에 따라 달라지는 부분을 다시 그립니다.
function refresh() {
  const type = sourceType();
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== type;
  $('link-hint').textContent = linkHint($('link').value.trim());
  const length = $('code').value.trim().length;
  $('code-hint').textContent = length ? `${length.toLocaleString('ko-KR')}자` : 'Claude에서 코드를 복사해 붙여 넣으면 됩니다.';

  for (const chip of $('genre-chips').children) chip.setAttribute('aria-pressed', String(chip.textContent === $('genre').value.trim()));

  if (!form.game) {
    if ($('game-id').value === form.autoId) {
      form.autoId = suggestId();
      $('game-id').value = form.autoId;
    }
    $('id-text').textContent = $('game-id').value;
  }

  const photo = form.photoUrl ?? (form.game && !form.removeCover ? savedPhoto(form.game) : null);
  const preview = { ...form.game, id: form.game?.id ?? $('game-id').value, title: $('title').value.trim() || '게임 이름', genre: $('genre').value.trim() };
  $('cover-preview').replaceChildren(makeCover(preview, photo));
  $('cover-button').textContent = photo ? '다른 사진 고르기' : '사진 고르기';
  $('cover-clear').hidden = !photo;
}

// 코드나 파일에 제목이 있으면 비어 있는 이름 칸을 채웁니다.
function fillTitle(html) {
  const found = html.slice(0, 200_000).match(/<title[^>]*>([^<]{1,80})<\/title>/i);
  if (!found || ($('title').value && $('title').value !== form.autoTitle)) return;
  const title = new DOMParser().parseFromString(found[1], 'text/html').body.textContent.replace(/\s+/g, ' ').trim().slice(0, 60);
  if (!title) return;
  form.autoTitle = title;
  $('title').value = title;
}

$('edit-form').addEventListener('input', (e) => {
  form.dirty = true;
  if (e.target.id === 'code') fillTitle(e.target.value);
  if (!['files', 'cover'].includes(e.target.id)) refresh();
});

for (const button of document.querySelectorAll('[data-paste]')) {
  button.addEventListener('click', async () => {
    const field = $(button.dataset.paste);
    try {
      field.value = (await navigator.clipboard.readText()).trim();
      field.dispatchEvent(new Event('input', { bubbles: true }));
    } catch {
      field.focus();
      showError($('edit-error'), '붙여넣기 권한이 없습니다. 입력 칸을 길게 눌러 붙여 넣어 주세요.');
    }
  });
}

async function takeFiles(list) {
  const files = [...list];
  if (!files.length) return;
  form.files = files;
  form.dirty = true;
  const size = files.reduce((sum, file) => sum + file.size, 0);
  const amount = size < 1024 * 1024 ? `${Math.max(1, Math.round(size / 1024))}KB` : `${(size / 1024 / 1024).toFixed(1)}MB`;
  $('files-text').textContent = files.length === 1 ? `${files[0].name} (${amount})` : `${files.length}개 파일 (${amount})`;
  const page = files.find((file) => /\.html?$/i.test(file.name));
  if (page) fillTitle(await page.slice(0, 200_000).text());
  refresh();
}

$('files').addEventListener('change', (e) => takeFiles(e.target.files));
$('drop').addEventListener('dragover', (e) => { e.preventDefault(); $('drop').classList.add('is-over'); });
$('drop').addEventListener('dragleave', () => $('drop').classList.remove('is-over'));
$('drop').addEventListener('drop', (e) => {
  e.preventDefault();
  $('drop').classList.remove('is-over');
  takeFiles(e.dataTransfer.files);
});

// 사진을 표지 크기(1280 x 800)로 줄여 jpg로 바꿉니다.
$('cover').addEventListener('change', async (e) => {
  const file = e.target.files[0];
  e.target.value = '';
  if (!file) return;
  showError($('edit-error'));
  try {
    const image = await createImageBitmap(file, { imageOrientation: 'from-image' });
    const canvas = el('canvas');
    canvas.width = 1280;
    canvas.height = 800;
    const scale = Math.max(1280 / image.width, 800 / image.height);
    const [w, h] = [image.width * scale, image.height * scale];
    const draw = canvas.getContext('2d');
    draw.fillStyle = '#fff';
    draw.fillRect(0, 0, 1280, 800);
    draw.imageSmoothingQuality = 'high';
    draw.drawImage(image, (1280 - w) / 2, (800 - h) / 2, w, h);
    const blob = await new Promise((done) => canvas.toBlob(done, 'image/jpeg', 0.86));
    if (form.photoUrl) URL.revokeObjectURL(form.photoUrl);
    form.photo = blob;
    form.photoUrl = URL.createObjectURL(blob);
    form.removeCover = false;
    form.dirty = true;
    refresh();
  } catch {
    showError($('edit-error'), '이 사진은 열 수 없습니다. jpg나 png 사진으로 골라 주세요.');
  }
});

$('cover-clear').addEventListener('click', () => {
  if (form.photoUrl) URL.revokeObjectURL(form.photoUrl);
  form.photo = null;
  form.photoUrl = null;
  form.removeCover = Boolean(form.game?.hasCover);
  form.dirty = true;
  refresh();
});

function findMissing(type) {
  if (type === 'link' && !$('link').value.trim()) return [$('link'), '게임 주소를 넣어 주세요.'];
  if (type === 'code' && !$('code').value.trim()) return [$('code'), '게임 코드를 붙여 넣어 주세요.'];
  if (type === 'files' && !form.files.length) return [$('files'), '게임 파일을 골라 주세요.'];
  for (const [id, label] of [['title', '게임 이름을'], ['genre', '장르를'], ['desc', '한 줄 설명을']]) {
    if (!$(id).value.trim()) return [$(id), `${label} 적어 주세요.`];
  }
  return null;
}

// 첫 줄에 JSON, 그 뒤에 파일 내용을 차례로 붙입니다.
function pack(type, allowSecrets) {
  const parts = [];
  if (type === 'code') parts.push({ kind: 'code', data: new Blob([$('code').value]) });
  if (type === 'files') for (const file of form.files) parts.push({ kind: 'game', name: file.webkitRelativePath || file.name, data: file });
  if (form.photo) parts.push({ kind: 'cover', data: form.photo });
  const head = {
    mode: form.game ? 'edit' : 'new',
    id: form.game?.id ?? $('game-id').value.trim(),
    title: $('title').value,
    genre: $('genre').value,
    desc: $('desc').value.trim() + ($('pc-only').checked ? PC_ONLY : ''),
    multiplayer: $('multiplayer').checked,
    paused: $('paused').checked,
    source: { type, ...(type === 'link' && { url: $('link').value.trim() }) },
    removeCover: form.removeCover,
    allowSecrets,
    parts: parts.map(({ kind, name, data }) => ({ kind, name, size: data.size })),
  };
  return new Blob([`${JSON.stringify(head)}\n`, ...parts.map(({ data }) => data)]);
}

async function save(allowSecrets = false) {
  const type = sourceType();
  showError($('edit-error'));
  const missing = findMissing(type);
  if (missing) {
    showError($('edit-error'), missing[1]);
    missing[0].focus();
    return;
  }
  const body = pack(type, allowSecrets);
  if (body.size > MAX_UPLOAD) return showError($('edit-error'), '파일이 너무 큽니다. 한 번에 29MB까지 올릴 수 있습니다.');

  const label = $('save').textContent;
  const title = $('title').value.trim();
  const isNew = !form.game;
  form.saving = true;
  $('save').disabled = $('delete').disabled = true;
  $('save').textContent = '저장하는 중';
  let secrets = null;
  try {
    const result = await api('POST', 'save', body, (done) => {
      if (body.size > 500_000) $('save').textContent = done < 1 ? `올리는 중 ${Math.floor(done * 100)}%` : '저장하는 중';
    });
    form.saving = false;
    if (form.photoUrl) freshPhotos.set(form.game?.id ?? $('game-id').value.trim(), form.photoUrl);
    await loadGames().catch(() => {});
    goToList();
    watchDeploy(result.check, `'${title}' ${isNew ? '등록을' : '수정을'}`);
  } catch (error) {
    secrets = error.body?.secrets;
    if (!secrets) showError($('edit-error'), error.message);
  }
  form.saving = false;
  $('save').disabled = $('delete').disabled = false;
  $('save').textContent = label;

  if (secrets && await ask({
    title: '비밀 키가 들어 있는 것 같습니다',
    text: '허브는 누구나 볼 수 있어서 키를 올리면 다른 사람이 쓸 수 있습니다. 취소하고 코드에서 키를 지워 주세요.',
    list: secrets,
    yes: '키가 아닙니다. 올리기',
    danger: true,
  })) await save(true);
}

// 받침에 따라 을/를을 고릅니다.
function object(word) {
  const code = word.charCodeAt(word.length - 1) - 0xac00;
  if (code >= 0 && code < 11172) return code % 28 ? '을' : '를';
  return '을(를)';
}

$('edit-form').addEventListener('submit', (e) => {
  e.preventDefault();
  if (!form.saving) save();
});

$('delete').addEventListener('click', async () => {
  const { game } = form;
  const sure = await ask({
    title: `'${game.title}'${object(game.title)} 삭제할까요?`,
    text: game.hasFiles
      ? '목록에서 빠지고, 허브에 올린 게임 파일과 표지도 지워집니다. 잠깐 감추려면 취소하고 "준비 중으로 표시"를 켜 주세요.'
      : '목록에서 빠집니다. 연결된 주소의 게임은 지워지지 않습니다.',
    yes: '삭제',
    danger: true,
  });
  if (!sure) return;
  form.saving = true;
  $('save').disabled = $('delete').disabled = true;
  try {
    const result = await api('POST', 'delete', { id: game.id });
    form.saving = false;
    games = games.filter((item) => item.id !== game.id);
    goToList();
    watchDeploy(result.check, `'${game.title}' 삭제를`);
  } catch (error) {
    showError($('edit-error'), error.message);
  }
  form.saving = false;
  $('save').disabled = $('delete').disabled = false;
});

// 화면을 보고 있는 동안에는 무료 서버가 잠들지 않게 합니다.
setInterval(() => {
  if (!document.hidden && !$('app').hidden) fetch('/healthz', { cache: 'no-store' }).catch(() => {});
}, 9 * 60_000);

start();
