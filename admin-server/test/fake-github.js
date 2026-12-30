// 시험용 GitHub. 관리자 서버가 쓰는 기능만 메모리에서 흉내 냅니다.
import { createHash } from 'node:crypto';
import { createServer } from 'node:http';

const TOKEN = 'test-token';
const sha1 = (type, body) => createHash('sha1').update(`${type} ${body.length}\0`).update(body).digest('hex');

export class FakeGitHub {
  constructor(files) {
    this.blobs = new Map();
    this.trees = new Map();
    this.commits = new Map();
    this.log = [];
    this.conflicts = 0;
    this.onConflict = null;
    this.fail = null;
    const tree = this.addTree(new Map(Object.entries(files).map(([path, body]) => [path, this.addBlob(Buffer.from(body))])));
    this.head = this.addCommit({ message: 'start', tree, parents: [] });
    this.server = createServer((req, res) => this.handle(req, res));
  }

  addBlob(body) { const sha = sha1('blob', body); this.blobs.set(sha, body); return sha; }
  addTree(files) { const sha = sha1('tree', Buffer.from(JSON.stringify([...files].sort()))); this.trees.set(sha, files); return sha; }
  addCommit(commit) { const sha = sha1('commit', Buffer.from(JSON.stringify(commit) + this.commits.size)); this.commits.set(sha, commit); return sha; }

  get files() { return this.trees.get(this.commits.get(this.head).tree); }
  text(path) { return this.files.has(path) ? this.blobs.get(this.files.get(path)).toString('utf8') : null; }
  get games() { return JSON.parse(this.text('games.json')).games; }
  get message() { return this.commits.get(this.head).message; }

  // 다른 사람이 먼저 커밋한 상황
  pushOutside(path, body) {
    const files = new Map(this.files).set(path, this.addBlob(Buffer.from(body)));
    this.head = this.addCommit({ message: 'outside', tree: this.addTree(files), parents: [this.head] });
  }

  async handle(req, res) {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    const body = chunks.length ? JSON.parse(Buffer.concat(chunks)) : null;
    const [, , , , ...rest] = req.url.split('?')[0].split('/');
    const path = rest.join('/');
    this.log.push(`${req.method} ${path}`);
    const send = (status, data) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(data)); };

    if (this.fail) return send(this.fail, { message: 'failed' });
    if (req.headers.authorization !== `Bearer ${TOKEN}`) return send(401, { message: 'Bad credentials' });
    const [, kind, sha] = rest;
    if (req.method === 'GET' && path === 'git/ref/heads/main') return send(200, { object: { sha: this.head } });
    if (req.method === 'GET' && kind === 'commits') return send(200, { tree: { sha: this.commits.get(sha).tree } });
    if (req.method === 'GET' && kind === 'trees') {
      return send(200, { truncated: false, tree: [...this.trees.get(sha)].map(([p, s]) => ({ path: p, type: 'blob', sha: s })) });
    }
    if (req.method === 'GET' && kind === 'blobs') return send(200, { content: this.blobs.get(sha).toString('base64') });
    if (req.method === 'POST' && kind === 'blobs') return send(201, { sha: this.addBlob(Buffer.from(body.content, body.encoding)) });
    if (req.method === 'POST' && kind === 'trees') {
      const files = new Map(this.trees.get(body.base_tree));
      for (const item of body.tree) {
        if (item.sha === null) files.delete(item.path);
        else if (this.blobs.has(item.sha)) files.set(item.path, item.sha);
        else return send(422, { message: 'no blob' });
      }
      return send(201, { sha: this.addTree(files) });
    }
    if (req.method === 'POST' && kind === 'commits') return send(201, { sha: this.addCommit(body) });
    if (req.method === 'PATCH' && path === 'git/refs/heads/main') {
      if (this.conflicts > 0) { this.conflicts--; this.onConflict?.(); }
      if (this.commits.get(body.sha).parents[0] !== this.head) return send(422, { message: 'Update is not a fast forward' });
      this.head = body.sha;
      return send(200, { object: { sha: this.head } });
    }
    send(404, { message: 'Not Found' });
  }
}

export const listen = (server) => new Promise((done) => server.listen(0, '127.0.0.1', () => done(`http://127.0.0.1:${server.address().port}`)));
export { TOKEN };
