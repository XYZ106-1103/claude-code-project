// GitHub 저장소를 읽고, 여러 파일을 커밋 하나로 묶어 저장합니다.
import { UserError } from './games.js';

export class GitHub {
  constructor({ token, repo, branch, api = 'https://api.github.com' }) {
    this.token = token;
    this.repo = repo;
    this.branch = branch;
    this.api = api;
    this.queue = Promise.resolve();
  }

  async call(method, path, body) {
    let response;
    try {
      response = await fetch(`${this.api}/repos/${this.repo}${path}`, {
        method,
        headers: {
          Accept: 'application/vnd.github+json',
          Authorization: `Bearer ${this.token}`,
          'User-Agent': 'game-hub-admin',
          'X-GitHub-Api-Version': '2022-11-28',
          ...(body && { 'Content-Type': 'application/json' }),
        },
        body: body && JSON.stringify(body),
        signal: AbortSignal.timeout(60_000),
      });
    } catch {
      throw new UserError('GitHub에 연결하지 못했습니다. 잠시 뒤 다시 해 주세요.', 502);
    }
    if (response.ok) return response.json();

    const detail = await response.json().catch(() => ({}));
    console.error('GitHub', method, path.split('?')[0], response.status, detail.message);
    if (response.status === 401) throw new UserError('GitHub 열쇠가 만료되었거나 잘못되었습니다. 새로 만들어 Render의 GITHUB_TOKEN에 넣어 주세요.', 502);
    if (response.status === 403 || response.status === 404) {
      throw new UserError('GitHub 열쇠에 이 저장소를 고칠 권한이 없습니다. 저장소 선택과 Contents 권한(Read and write)을 확인해 주세요.', 502);
    }
    const error = new UserError('GitHub에 저장하지 못했습니다. 잠시 뒤 다시 해 주세요.', 502);
    error.githubStatus = response.status;
    throw error;
  }

  async read() {
    const ref = await this.call('GET', `/git/ref/heads/${this.branch}`);
    const head = ref.object.sha;
    const commit = await this.call('GET', `/git/commits/${head}`);
    const tree = await this.call('GET', `/git/trees/${commit.tree.sha}?recursive=1`);
    if (tree.truncated) throw new UserError('저장소에 파일이 너무 많아 목록을 다 읽지 못했습니다.', 502);
    const files = new Map(tree.tree.filter((item) => item.type === 'blob').map((item) => [item.path, item.sha]));
    if (!files.has('games.json')) throw new UserError('저장소에 games.json이 없습니다.', 502);
    const blob = await this.call('GET', `/git/blobs/${files.get('games.json')}`);
    return { head, tree: commit.tree.sha, files, gamesJson: Buffer.from(blob.content, 'base64').toString('utf8') };
  }

  // change(현재 상태) -> { message, write: Map(경로 -> Buffer), remove: [경로] }
  // 한 번에 하나씩 처리하고, 그사이 저장소가 바뀌었으면 최신 상태에서 다시 합니다.
  commit(change) {
    const run = this.queue.then(() => this.#commit(change));
    this.queue = run.catch(() => {});
    return run;
  }

  async #commit(change) {
    const blobs = new Map();
    for (let attempt = 1; ; attempt++) {
      const state = await this.read();
      const { message, write, remove = [] } = change(state);

      const waiting = [...write].filter(([, data]) => !blobs.has(data));
      const worker = async () => {
        for (let item = waiting.pop(); item; item = waiting.pop()) {
          const blob = await this.call('POST', '/git/blobs', { content: item[1].toString('base64'), encoding: 'base64' });
          blobs.set(item[1], blob.sha);
        }
      };
      await Promise.all([worker(), worker(), worker()]);

      const entry = (path, sha) => ({ path, mode: '100644', type: 'blob', sha });
      const items = [
        ...[...write].filter(([path, data]) => state.files.get(path) !== blobs.get(data)).map(([path, data]) => entry(path, blobs.get(data))),
        ...remove.filter((path) => state.files.has(path) && !write.has(path)).map((path) => entry(path, null)),
      ];
      if (!items.length) return { changed: [], sha: state.head };

      const tree = await this.call('POST', '/git/trees', { base_tree: state.tree, tree: items });
      const commit = await this.call('POST', '/git/commits', { message, tree: tree.sha, parents: [state.head] });
      try {
        await this.call('PATCH', `/git/refs/heads/${this.branch}`, { sha: commit.sha, force: false });
        return { changed: items.map((item) => item.path), sha: commit.sha };
      } catch (error) {
        if (error.githubStatus !== 422 || attempt >= 3) throw error;
      }
    }
  }
}
