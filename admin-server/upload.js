// 올린 코드와 파일을 games/폴더명/ 에 넣을 수 있는 모양으로 바꿉니다.
import { inflateRawSync } from 'node:zlib';
import { UserError } from './games.js';

export const LIMITS = {
  body: 30 * 1024 * 1024,
  unpacked: 60 * 1024 * 1024,
  file: 25 * 1024 * 1024,
  files: 300,
  cover: 3 * 1024 * 1024,
};
const MB = (bytes) => `${Math.round(bytes / 1024 / 1024)}MB`;

// 요청 본문: JSON 한 줄, 줄바꿈, 그 뒤로 파일 내용이 차례로 이어집니다.
export function readFrame(body) {
  const end = body.indexOf(10);
  let form;
  try {
    form = JSON.parse(body.subarray(0, end).toString('utf8'));
    if (typeof form !== 'object' || form === null) throw new TypeError();
  } catch {
    throw new UserError('요청을 읽을 수 없습니다. 페이지를 새로고침한 뒤 다시 해 주세요.');
  }
  let at = end + 1;
  const parts = (Array.isArray(form.parts) ? form.parts : []).map((part) => {
    if (!Number.isSafeInteger(part?.size) || part.size < 0 || at + part.size > body.length) {
      throw new UserError('파일이 중간에 끊겼습니다. 다시 올려 주세요.');
    }
    const data = body.subarray(at, at + part.size);
    at += part.size;
    return { kind: String(part.kind), name: String(part.name ?? ''), data };
  });
  if (at !== body.length) throw new UserError('파일이 중간에 끊겼습니다. 다시 올려 주세요.');
  return { form, parts };
}

/* ---------- 압축 풀기 ---------- */

function decodeName(bytes, isUtf8) {
  if (!isUtf8) {
    try {
      return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
    } catch {
      return new TextDecoder('euc-kr').decode(bytes); // 한글 윈도우에서 만든 압축 파일
    }
  }
  return new TextDecoder('utf-8').decode(bytes);
}

export function unzip(zip) {
  const broken = () => new UserError('압축 파일을 열 수 없습니다. zip 형식으로 다시 압축해 주세요.');
  let eocd = -1;
  for (let i = zip.length - 22; i >= Math.max(0, zip.length - 22 - 65535); i--) {
    if (zip.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  }
  if (eocd < 0) throw broken();

  const count = zip.readUInt16LE(eocd + 10);
  let at = zip.readUInt32LE(eocd + 16);
  if (count === 0xffff || at === 0xffffffff) throw broken();

  const files = [];
  let total = 0;
  try {
    for (let i = 0; i < count; i++) {
      if (zip.readUInt32LE(at) !== 0x02014b50) throw broken();
      const flags = zip.readUInt16LE(at + 8);
      const method = zip.readUInt16LE(at + 10);
      const packed = zip.readUInt32LE(at + 20);
      const size = zip.readUInt32LE(at + 24);
      const nameLength = zip.readUInt16LE(at + 28);
      const local = zip.readUInt32LE(at + 42);
      const name = decodeName(zip.subarray(at + 46, at + 46 + nameLength), Boolean(flags & 0x800));
      at += 46 + nameLength + zip.readUInt16LE(at + 30) + zip.readUInt16LE(at + 32);
      if (/[\\/]$/.test(name)) continue;
      if (flags & 1) throw new UserError('암호가 걸린 압축 파일은 쓸 수 없습니다.');

      total += size;
      if (size > LIMITS.file) throw new UserError(`${name} 파일이 너무 큽니다. 파일 하나는 ${MB(LIMITS.file)}까지 됩니다.`);
      if (total > LIMITS.unpacked) throw new UserError(`압축을 푼 크기가 너무 큽니다. 모두 합쳐 ${MB(LIMITS.unpacked)}까지 됩니다.`);
      if (files.length >= LIMITS.files) throw new UserError(`파일이 너무 많습니다. ${LIMITS.files}개까지 됩니다.`);

      if (zip.readUInt32LE(local) !== 0x04034b50) throw broken();
      const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
      const raw = zip.subarray(start, start + packed);
      if (raw.length !== packed) throw broken();
      let data;
      if (method === 0) data = raw;
      else if (method === 8) data = size ? inflateRawSync(raw, { maxOutputLength: size }) : Buffer.alloc(0);
      else throw broken();
      if (data.length !== size) throw broken();
      files.push({ name, data });
    }
  } catch (error) {
    throw error instanceof UserError ? error : broken();
  }
  return files;
}

/* ---------- 게임 파일 정리 ---------- */

function cleanPath(name) {
  const path = name.normalize('NFC').replaceAll('\\', '/').replace(/^(\.\/)+/, '');
  const parts = path.split('/');
  if (path.startsWith('/') || path.length > 200 || /[\u0000-\u001f\u007f<>:"|?*]/.test(path) || parts.some((p) => p === '' || p === '.' || p === '..')) {
    throw new UserError(`쓸 수 없는 파일 이름이 있습니다: ${name.slice(0, 60)}`);
  }
  // 맥 압축 찌꺼기와 .git, .env 같은 숨은 파일은 넣지 않습니다.
  if (parts.some((p) => p.startsWith('.') || p === '__MACOSX' || p === 'Thumbs.db')) return null;
  return path;
}

const isHtml = (path) => /\.html?$/i.test(path);

export function wrapHtml(source) {
  // 대화에서 복사하면 앞뒤에 ```html 표시가 붙기도 합니다.
  const code = source.replace(/^\uFEFF/, '').trim().replace(/^```\w*\r?\n([\s\S]*?)\r?\n```$/, '$1').trim();
  if (!code) throw new UserError('게임 코드가 비어 있습니다.');
  const isPage = /<(!doctype html|html|head|body|script)\b/i.test(code);
  if (!isPage && /\bexport\s+default\b|\bfrom\s+['"]react['"]|\buseState\b/.test(code)) {
    throw new UserError('React 코드는 허브에서 바로 열 수 없습니다. Claude에게 "HTML 파일 하나로 바꿔 줘"라고 부탁한 뒤 그 코드를 넣어 주세요.');
  }
  if (!isPage && !/<(canvas|svg|div|button)\b/i.test(code)) {
    throw new UserError('HTML 게임 코드가 아닌 것 같습니다. 코드 전체를 복사했는지 확인해 주세요.');
  }
  if (/^(\s|<!--[\s\S]*?-->)*<!doctype html/i.test(code)) return `${code}\n`;
  if (/<html[\s>]/i.test(code)) return `<!doctype html>\n${code}\n`;
  return `<!doctype html>
<html lang="ko">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
</head>
<body>
${code}
</body>
</html>
`;
}

// 결과: Map(게임 폴더 안 경로 -> 내용). index.html이 반드시 있습니다.
export function gameFiles(parts) {
  let files = parts;
  if (!files.length) throw new UserError('게임 파일을 골라 주세요.');
  if (files.some(({ name }) => /\.zip$/i.test(name))) {
    if (files.length > 1) throw new UserError('압축 파일은 하나만 올려 주세요.');
    files = unzip(files[0].data);
  }

  const out = new Map();
  let total = 0;
  for (const { name, data } of files) {
    const path = cleanPath(name);
    if (!path) continue;
    if (data.length > LIMITS.file) throw new UserError(`${path} 파일이 너무 큽니다. 파일 하나는 ${MB(LIMITS.file)}까지 됩니다.`);
    total += data.length;
    out.set(path, data);
  }
  if (total > LIMITS.unpacked) throw new UserError(`파일이 너무 큽니다. 모두 합쳐 ${MB(LIMITS.unpacked)}까지 됩니다.`);
  if (out.size > LIMITS.files) throw new UserError(`파일이 너무 많습니다. ${LIMITS.files}개까지 됩니다.`);

  // 폴더째 압축한 경우 바깥 폴더를 벗깁니다.
  while (out.size && ![...out.keys()].some((path) => !path.includes('/'))) {
    const top = new Set([...out.keys()].map((path) => path.split('/')[0]));
    if (top.size !== 1) break;
    for (const [path, data] of [...out]) {
      out.delete(path);
      out.set(path.slice(path.indexOf('/') + 1), data);
    }
  }

  if (!out.has('index.html')) {
    const pages = [...out.keys()].filter((path) => isHtml(path) && !path.includes('/'));
    if (pages.length !== 1) {
      throw new UserError(pages.length ? 'html 파일이 여러 개입니다. 시작 파일의 이름을 index.html로 바꿔 주세요.' : '게임을 시작할 html 파일이 없습니다.');
    }
    out.set('index.html', out.get(pages[0]));
    out.delete(pages[0]);
  }
  // UTF-8이 아닌 옛 인코딩 파일은 글자가 깨지지 않게 그대로 둡니다.
  let page = null;
  try {
    page = new TextDecoder('utf-8', { fatal: true }).decode(out.get('index.html'));
  } catch { /* 그대로 둠 */ }
  if (page !== null) out.set('index.html', Buffer.from(wrapHtml(page)));
  return out;
}

export function checkCover(data) {
  if (data.length > LIMITS.cover) throw new UserError(`표지 사진이 너무 큽니다. ${MB(LIMITS.cover)}까지 됩니다.`);
  if (data.length < 4 || data[0] !== 0xff || data[1] !== 0xd8 || data[2] !== 0xff) throw new UserError('표지 사진을 읽을 수 없습니다. 다른 사진으로 해 주세요.');
  return data;
}

/* ---------- 비밀 정보 검사 ---------- */

// 저장소와 사이트가 공개라서, 열쇠처럼 보이는 글자가 있으면 한 번 더 묻습니다.
const edge = '[A-Za-z0-9+/=_-]';
const SECRETS = [
  ['GitHub 열쇠', `gh[pousr]_[A-Za-z0-9]{30,}|github_pat_[A-Za-z0-9_]{40,}`],
  ['Claude API 키', `sk-ant-[A-Za-z0-9_-]{20,}`],
  ['OpenAI API 키', `sk-(?!ant-)[A-Za-z0-9_-]{32,}`],
  ['Google API 키', `AIza[A-Za-z0-9_-]{35}`],
  ['AWS 키', `AKIA[A-Z0-9]{16}`],
  ['Render API 키', `rnd_[A-Za-z0-9]{24,}`],
].map(([label, body]) => [label, new RegExp(`(?<!${edge})(?:${body})(?!${edge})`)]);
SECRETS.push(['비밀 열쇠 파일', /-----BEGIN [A-Z ]*PRIVATE KEY-----/]);

export function findSecrets(files) {
  const found = [];
  for (const [path, data] of files) {
    if (!/\.(html?|m?js|json|css|txt|md|xml|svg|ya?ml|ts|jsx|tsx)$/i.test(path)) continue;
    const source = data.toString('utf8');
    for (const [label, pattern] of SECRETS) if (pattern.test(source)) found.push(`${path}: ${label}`);
  }
  return found;
}
