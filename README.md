# 게임 허브

직접 만든 게임을 모아 둔 사이트입니다. 빌드 과정이 없는 HTML, CSS, JS로 되어 있고 Render Static Site로 배포합니다.

```
index.html          첫 화면
games.json          게임 목록 (평소에는 이 파일만 고치면 됩니다)
games/폴더명/       게임 파일. index.html이 있어야 합니다
covers/폴더명.jpg   표지 사진. 없으면 게임 이름이 들어간 기본 표지가 나옵니다
assets/             화면 코드, 기본 표지 그림, 글꼴
admin-server/       관리자 페이지와 서버
render.yaml         Render 배포 설정
```

## 관리자 페이지

[game-hub-rdwj.onrender.com/admin](https://game-hub-rdwj.onrender.com/admin)에서 로그인해 게임을 등록, 수정, 삭제하고 순서를 바꿉니다. 저장하면 이 저장소에 커밋되고, Render가 허브를 다시 배포합니다. 게임은 세 가지 방법으로 넣습니다.

- **링크**: 게임 주소를 붙여 넣습니다. claude.ai 게임은 공개로 공유한 주소여야 합니다.
- **코드**: HTML 게임 코드를 통째로 붙여 넣습니다.
- **파일**: html 파일 하나나 게임 폴더를 압축한 zip 파일을 올립니다. 한 번에 29MB까지 됩니다.

### 처음 한 번 설정하기

Render의 `game-hub-admin` 서비스에서 **Environment**를 열고 값 두 개를 넣습니다. 이 값은 저장소나 채팅에 적지 않습니다.

| 이름 | 값 |
| --- | --- |
| `GITHUB_TOKEN` | GitHub의 [fine-grained token](https://github.com/settings/personal-access-tokens/new?name=game-hub-admin&expires_in=366&contents=write). Repository access는 **Only select repositories**로 이 저장소만 고르고, Contents 권한은 **Read and write**로 둡니다 |
| `ADMIN_PASSWORD` | 관리자 비밀번호. 10자 이상이고 다른 곳에서 쓰지 않는 것 |

토큰이 만료되면 저장할 때 안내가 나옵니다. 새로 만들어 `GITHUB_TOKEN`만 바꾸면 됩니다. 비밀번호를 바꾸거나 토큰을 바꾸면 로그인이 모두 풀립니다.

### 알아 둘 점

- 무료 서버라 한동안 쓰지 않으면 잠들고, 다시 열 때 1분쯤 걸립니다. 허브는 영향을 받지 않습니다.
- 비밀번호를 8번 틀리면 15분 동안 잠깁니다.
- 저장소가 공개라서 삭제한 게임도 GitHub의 커밋 기록에는 남습니다.

서버 시험은 `admin-server` 폴더에서 `npm test`로 돌립니다. 설치할 패키지는 없습니다.

## 목록에 있는 게임에 파일 넣기

관리자 페이지 대신 파일을 직접 고쳐도 됩니다.

`ready`가 `false`인 게임은 파일을 넣고 값 하나만 바꾸면 허브에서 바로 열립니다. 지금 예비 링크로 연결된 `변신 기어`(폴더명 `gear`)를 예로 들면:

1. 게임 파일을 `games/gear/index.html`로 올립니다. 이미지나 소리 파일이 따로 있으면 같은 폴더에 함께 넣습니다.
2. `games.json`에서 `"id": "gear"`를 찾아 `"ready": false`를 `"ready": true`로 바꿉니다.
3. 저장(커밋)하면 Render가 자동으로 다시 배포합니다.

파일을 올리지 않고 `ready`만 `true`로 바꾸면 카드를 눌렀을 때 빈 페이지(404)가 나옵니다.

게임을 고칠 때는 `games/폴더명/index.html`을 새 파일로 덮어쓰면 됩니다.

## 새 게임 추가하기

### 파일로 넣는 게임

1. 폴더명을 정합니다. 영어 소문자와 숫자만 쓰는 것이 안전합니다. 예: `mygame`
2. 게임 파일을 `games/mygame/index.html`로 올립니다.
3. 표지 사진이 있으면 `covers/mygame.jpg`로 올립니다. 가로 1280, 세로 800 크기가 딱 맞습니다. 확장자는 소문자 `.jpg`여야 합니다.
4. `games.json`의 목록에 아래 내용을 추가합니다. 앞 게임의 `}` 뒤에 쉼표(`,`)를 꼭 넣고, 마지막 게임 뒤에는 넣지 않습니다.

```json
{
  "id": "mygame",
  "title": "내 새 게임",
  "genre": "퍼즐",
  "desc": "한 줄 설명",
  "ready": true
}
```

### 주소로 여는 멀티플레이 게임

`multiplayer`를 `true`로 두고 `url`에 주소를 적으면 맨 위에 크게 나옵니다. `ready`는 필요 없습니다.

```json
{
  "id": "mymulti",
  "title": "내 멀티 게임",
  "genre": "FPS",
  "desc": "한 줄 설명",
  "multiplayer": true,
  "url": "https://my-multi.onrender.com"
}
```

### 항목 설명

| 항목 | 뜻 |
| --- | --- |
| `id` | 폴더명. 게임 폴더와 표지 파일 이름에 똑같이 쓰입니다 |
| `title` | 게임 이름 |
| `genre` | 장르. 처음 쓰는 장르를 적으면 장르 버튼도 자동으로 생깁니다 |
| `desc` | 한 줄 설명 |
| `multiplayer` | `true`면 맨 위 멀티플레이 구역에 나옵니다 |
| `url` | 게임 주소. 적어 두면 항상 이 주소로 연결됩니다 |
| `ready` | `games/폴더명/index.html`이 있으면 `true`, 없으면 `false` |
| `fallback` | 예비 링크. `ready`가 `false`일 때 대신 연결됩니다 |
| `paused` | `true`면 연결된 게임이 있어도 '준비 중'으로 표시합니다 |
| `art` | 기본 표지 그림을 직접 고를 때만 적습니다 (아래 참고) |

연결은 `url` → 게임 파일(`ready`) → `fallback` 순서로 정해집니다. 셋 다 없으면 '준비 중'으로 표시되고 눌리지 않습니다. 화면에 나오는 순서는 `games.json`에 적힌 순서와 같습니다.

### 기본 표지 그림

표지 사진이 없는 게임은 장르에 맞는 그림이 자동으로 붙습니다. 다른 그림을 쓰려면 `"art": "kart"`처럼 적습니다.

`island` 섬, `dungeon` 문, `nextcity` 도로, `scrapheart` 심장, `arena` 블랙홀, `gear` 변신 로봇, `battle` 두 진영, `kings` 보석, `metamorph` 질주, `fantasy` 산, `ash` 불꽃, `windup` 태엽, `abyss` 음파 탐지기, `neoncity` 빌딩, `perspective` 방, `kart` 트랙, `forest` 숲, `factory` 컨베이어, `d24` 시계, `cosmos` 행성, `zoom` 액자, `plain` 도형

## onrender.com 서버 깨우기

Render 무료 서버는 한동안 접속이 없으면 잠듭니다. 주소가 `onrender.com`인 게임에는 "첫 접속은 1분쯤 걸려요" 안내가 자동으로 붙습니다. 카드에 마우스를 올리거나 손가락으로 누르면 그 서버 하나만 미리 깨웁니다. 페이지를 열거나 화면을 넘기는 것만으로는 깨우지 않고, 한 번 깨운 서버는 10분 동안 다시 부르지 않습니다.

## 내 컴퓨터에서 열어 보기

`index.html`을 바로 열면 게임 목록을 읽지 못합니다. 이 폴더에서 아래 명령을 실행하고 `http://localhost:8000`으로 접속합니다.

```
python3 -m http.server
```

"게임 목록을 불러오지 못했습니다"가 나오면 `games.json`의 쉼표나 따옴표가 빠졌는지 확인합니다. 크롬에서는 안내 아래 작은 글씨에 문제가 있는 줄 번호도 나옵니다.

## 배포

GitHub의 `main` 브랜치에 올리면 Render가 자동으로 배포합니다. 허브와 관리자 서버의 설정은 모두 `render.yaml`에 있습니다.

## 글꼴

[Wanted Sans](https://github.com/wanteddev/wanted-sans) (SIL Open Font License 1.1, `assets/fonts/LICENSE.txt`)
