import { coverArt } from './covers.js';

const $ = (id) => document.getElementById(id);
const calm = matchMedia('(prefers-reduced-motion: reduce)');

const NOTICE = '첫 접속은 1분쯤 걸려요';
const NOTICE_WAKING = '서버를 깨우는 중이에요. 첫 접속은 1분쯤 걸려요';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

/* ---------- 링크 ---------- */

function webUrl(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' || url.protocol === 'http:' ? url : null;
  } catch {
    return null;
  }
}

// 주소 > 게임 파일 > 예비 링크 순서. 아무것도 없거나 paused면 null(준비 중).
// server는 잠들 수 있는 onrender.com 서버일 때만 채워집니다.
function findLink(game) {
  if (game.paused === true) return null;
  if (game.ready === true && !game.url) {
    return { href: `games/${encodeURIComponent(game.id)}/index.html`, server: null };
  }
  const url = webUrl(game.url) ?? webUrl(game.fallback);
  if (!url) return null;
  return { href: url.href, server: url.hostname.endsWith('.onrender.com') ? url.origin : null };
}

/* ---------- 서버 미리 깨우기 ---------- */

// Render 무료 서버는 15분쯤 쉬면 잠들기 때문에, 10분 안에 깨운 서버는 다시 부르지 않습니다.
const WAKE_AGAIN_AFTER = 10 * 60 * 1000;
const wakes = new Map();

function wake(server) {
  const last = wakes.get(server);
  if (last && Date.now() - last.at < WAKE_AGAIN_AFTER) return last.done;

  const done = fetch(server, {
    mode: 'no-cors',
    cache: 'no-store',
    credentials: 'omit',
    signal: AbortSignal.timeout?.(120_000),
  }).then(() => {}, () => { wakes.delete(server); });
  wakes.set(server, { at: Date.now(), done });
  return done;
}

// 마우스를 올리거나, 손가락으로 누르거나, 키보드로 고르면 그 서버만 깨웁니다.
// 스쳐 지나가거나 화면을 미는 동작은 세지 않습니다.
function wakeOnIntent(node, getServer, notice) {
  let timer = 0;

  const start = async () => {
    const server = getServer();
    if (!server) return;
    notice.textContent = NOTICE_WAKING;
    notice.classList.add('is-waking');
    await wake(server);
    if (getServer() !== server) return;
    notice.textContent = NOTICE;
    notice.classList.remove('is-waking');
  };
  const later = (ms) => { clearTimeout(timer); timer = setTimeout(start, ms); };
  const cancel = () => clearTimeout(timer);

  node.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') later(120); });
  node.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') later(120); });
  node.addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') later(0); });
  node.addEventListener('pointercancel', cancel);
  node.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') cancel(); });
  node.addEventListener('focus', () => { if (node.matches(':focus-visible')) later(400); });
  node.addEventListener('blur', cancel);
}

/* ---------- 카드 ---------- */

function makeCover(game) {
  const art = coverArt(game);
  const cover = el('div', `cover tone-${art.tone}`);
  cover.innerHTML = art.svg;

  const title = el('span', 'cover-title', game.title);
  title.classList.toggle('is-long', game.title.length > 11);
  title.setAttribute('aria-hidden', 'true');
  cover.append(title);

  // 표지 사진이 있으면 기본 표지를 덮습니다.
  const img = el('img');
  img.alt = '';
  img.loading = 'lazy';
  img.decoding = 'async';
  img.addEventListener('load', () => {
    img.classList.add('is-loaded');
    cover.classList.add('has-photo');
  });
  img.addEventListener('error', () => img.remove());
  img.src = `covers/${encodeURIComponent(game.id)}.jpg`;
  cover.append(img);
  return cover;
}

function openMark() {
  const mark = el('span', 'open-mark');
  mark.innerHTML = '<svg viewBox="0 0 16 16" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 12 12 4M5.5 4H12v6.5"/></svg>';
  return mark;
}

function makeCard(game) {
  const link = findLink(game);
  const card = el('li', 'card');
  const inner = el(link ? 'a' : 'div', 'card-inner');
  const cover = makeCover(game);
  const body = el('div', 'card-body');
  inner.append(cover, body);
  card.append(inner);

  body.append(el('h3', '', game.title), el('p', 'desc', game.desc), el('p', 'meta', game.genre));

  if (!link) {
    card.classList.add('is-waiting');
    cover.append(el('span', 'wait-mark', '준비 중'));
    return card;
  }

  inner.href = link.href;
  inner.target = '_blank';
  inner.rel = 'noopener';
  cover.append(openMark());
  body.append(el('span', 'sr-only', '새 창에서 열림'));

  if (link.server) {
    const notice = el('p', 'notice', NOTICE);
    body.append(notice);
    wakeOnIntent(inner, () => link.server, notice);
  }
  return card;
}

// 화면에 보이는 표지만 움직이게 합니다.
const onScreen = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) target.classList.toggle('is-playing', isIntersecting);
}, { rootMargin: '40px' });

function showMulti(games) {
  if (!games.length) return;
  // 한 줄에 세 장씩 놓고, 남는 칸이 없도록 앞줄은 두 장(하나뿐이면 한 장)으로 크게 보여 줍니다.
  const big = games.length === 1 ? 0 : ((3 - (games.length % 3)) % 3) * 2;
  games.forEach((game, i) => {
    const card = makeCard(game);
    if (games.length === 1) card.classList.add('span-6');
    else if (i < big) card.classList.add('span-3');
    card.style.setProperty('--i', i);
    $('multi-list').append(card);
    onScreen.observe(card);
  });
  $('multi').hidden = false;
}

function showSolo(games) {
  if (!games.length) return;
  const cards = games.map((game) => {
    const node = makeCard(game);
    $('solo-list').append(node);
    onScreen.observe(node);
    return { node, genre: game.genre };
  });

  const ALL = '전체';
  const buttons = [ALL, ...new Set(games.map((game) => game.genre))].map((genre) => {
    const button = el('button', 'genre', genre);
    button.type = 'button';
    button.setAttribute('aria-pressed', String(genre === ALL));
    button.addEventListener('click', () => {
      for (const other of buttons) other.setAttribute('aria-pressed', String(other === button));
      filterCards(cards, (card) => genre === ALL || card.genre === genre);
      const shown = cards.filter((card) => !card.node.hidden).length;
      $('count').textContent = `${genre} 게임 ${shown}개`;
    });
    return button;
  });
  $('genres').append(...buttons);
  $('solo').hidden = false;
}

// 남는 카드는 새 자리로 미끄러지고, 새로 나오는 카드는 서서히 나타납니다.
function filterCards(cards, keep) {
  const before = new Map(cards.filter((c) => !c.node.hidden).map((c) => [c, c.node.getBoundingClientRect()]));
  for (const card of cards) card.node.hidden = !keep(card);
  if (calm.matches) return;

  const easing = 'cubic-bezier(.2, .8, .2, 1)';
  for (const card of cards) {
    if (card.node.hidden) continue;
    const from = before.get(card);
    const to = card.node.getBoundingClientRect();
    const frames = from
      ? [{ transform: `translate(${from.left - to.left}px, ${from.top - to.top}px)` }, { transform: 'none' }]
      : [{ opacity: 0, transform: 'scale(.94)' }, { opacity: 1, transform: 'none' }];
    card.node.getAnimations().forEach((a) => a.cancel());
    card.node.animate(frames, { duration: from ? 420 : 320, easing });
  }
}

/* ---------- 랜덤 게임 ---------- */

function setupRandom(games) {
  const playable = games.map((game) => ({ game, link: findLink(game) })).filter(({ link }) => link);
  if (!playable.length) return;

  const dialog = $('pick');
  const start = $('pick-start');
  const notice = $('pick-notice');
  let current = null;
  let run = 0;

  const draw = () => {
    const pool = playable.length > 1 ? playable.filter((p) => p !== current) : playable;
    return pool[Math.floor(Math.random() * pool.length)];
  };
  const showCover = ({ game }) => {
    const cover = makeCover(game);
    cover.classList.add('is-playing');
    $('pick-cover').replaceChildren(cover);
  };

  const roll = async () => {
    const id = ++run;
    const chosen = draw();
    $('pick-body').classList.add('is-rolling');
    start.removeAttribute('href');
    $('pick-title').textContent = '고르는 중';

    if (!calm.matches && playable.length > 2) {
      for (let i = 0; i < 9; i++) {
        current = draw();
        showCover(current);
        await new Promise((done) => setTimeout(done, 60 + i * i * 2.6));
        if (id !== run) return;
      }
    }

    current = chosen;
    showCover(chosen);
    $('pick-title').textContent = chosen.game.title;
    $('pick-desc').textContent = chosen.game.desc;
    notice.classList.toggle('is-off', !chosen.link.server);
    notice.textContent = NOTICE;
    notice.classList.remove('is-waking');
    start.href = chosen.link.href;
    $('pick-body').classList.remove('is-rolling');
  };

  wakeOnIntent(start, () => (start.hasAttribute('href') ? current?.link.server : null), notice);
  $('random').addEventListener('click', () => { dialog.showModal(); roll(); });
  $('pick-again').addEventListener('click', roll);
  $('pick-close').addEventListener('click', () => dialog.close());
  start.addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { run++; });
  $('random').hidden = false;
}

/* ---------- 시작 ---------- */

function showError(error) {
  console.error(error);
  const message = $('message');
  message.textContent = '게임 목록을 불러오지 못했습니다. 잠시 뒤 새로고침해 주세요.';
  message.append(el('small', '', `games.json: ${error.message}`));
  message.hidden = false;
}

try {
  const response = await fetch('games.json', { cache: 'no-cache' });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  const { games } = await response.json();
  showMulti(games.filter((game) => game.multiplayer));
  showSolo(games.filter((game) => !game.multiplayer));
  setupRandom(games);
} catch (error) {
  showError(error);
}
