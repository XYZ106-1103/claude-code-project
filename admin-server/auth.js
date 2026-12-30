// 비밀번호 로그인. 세션은 서명된 쿠키라서 서버가 잠들었다 깨어나도 유지됩니다.
import { createHash, createHmac, timingSafeEqual } from 'node:crypto';

const DAYS = 7;
const COOKIE = '__Host-hub';
const WINDOW = 15 * 60 * 1000;
const MAX_PER_VISITOR = 8;
const MAX_TOTAL = 60;

const hash = (value) => createHash('sha256').update(value).digest();

export class Auth {
  constructor({ password, secret, secure = true, now = Date.now }) {
    this.password = hash(password);
    // 비밀번호나 GitHub 열쇠를 바꾸면 이전 로그인은 모두 풀립니다.
    this.key = hash(`session\n${password}\n${secret}`);
    this.cookie = secure ? COOKIE : 'hub';
    this.flags = `Path=/; HttpOnly; SameSite=Strict${secure ? '; Secure' : ''}`;
    this.now = now;
    this.fails = new Map();
  }

  #sign(expires) {
    return createHmac('sha256', this.key).update(String(expires)).digest('base64url');
  }

  // 'ok' | 'wrong' | 'locked'
  check(password, visitor) {
    const now = this.now();
    let total = 0;
    for (const [who, times] of this.fails) {
      const recent = times.filter((time) => now - time < WINDOW);
      if (recent.length) this.fails.set(who, recent);
      else this.fails.delete(who);
      total += recent.length;
    }
    const mine = this.fails.get(visitor) ?? [];
    if (mine.length >= MAX_PER_VISITOR || total >= MAX_TOTAL) return 'locked';
    if (typeof password === 'string' && timingSafeEqual(hash(password), this.password)) {
      this.fails.delete(visitor);
      return 'ok';
    }
    this.fails.set(visitor, [...mine, now]);
    return 'wrong';
  }

  issue() {
    const expires = this.now() + DAYS * 86400_000;
    return `${this.cookie}=${expires}.${this.#sign(expires)}; Max-Age=${DAYS * 86400}; ${this.flags}`;
  }

  clear() {
    return `${this.cookie}=; Max-Age=0; ${this.flags}`;
  }

  valid(cookieHeader = '') {
    const pair = cookieHeader.split(/;\s*/).find((item) => item.startsWith(`${this.cookie}=`));
    if (!pair) return false;
    const [expires, sign = ''] = pair.slice(this.cookie.length + 1).split('.');
    const expected = Buffer.from(this.#sign(expires));
    const given = Buffer.from(sign);
    return given.length === expected.length && timingSafeEqual(given, expected) && Number(expires) > this.now();
  }
}
