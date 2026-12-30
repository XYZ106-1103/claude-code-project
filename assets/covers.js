// 기본 표지 그림.
// covers/폴더명.jpg 가 없을 때 게임 이름 뒤에 깔리는 도형 그림입니다.
// 색은 --l(밝음) --m(중간) --d(어두움) 변수로만 칠하고, 움직임은 covers.css에 있습니다.
// 화면 크기는 320 x 200. 왼쪽 아래에는 게임 이름이 놓이므로 그림은 오른쪽 위에 둡니다.

const L = 'fill="var(--l)"';
const M = 'fill="var(--m)"';
const D = 'fill="var(--d)"';

const times = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const delay = (s) => `style="animation-delay:${s.toFixed(2)}s"`;
const polar = (cx, cy, r, deg) => {
  const a = (deg * Math.PI) / 180;
  return [(cx + r * Math.cos(a)).toFixed(1), (cy + r * Math.sin(a)).toFixed(1)];
};

const ART = {
  // 좁혀지는 안전 구역
  island: {
    tone: 'pine',
    svg: () => `
      <path ${D} d="M118 -10c-18 34 6 52 0 84s28 44 58 40 38 40 82 34 74-36 72-74 4-60-10-84z"/>
      <path ${M} d="M146 14c-14 26 4 38 2 60s24 26 48 24 30 30 60 24 48-26 46-54-4-42-20-60-44-4-72-10-52-6-64 16z"/>
      <g fill="none" stroke="var(--l)">
        <circle class="a-zone" cx="222" cy="72" r="78" stroke-width="2.5"/>
        <circle cx="222" cy="72" r="26" stroke-width="1.5" stroke-dasharray="3 5"/>
      </g>
      ${[[196, 52], [236, 40], [262, 78], [214, 94], [184, 82], [244, 104]].map(([x, y], i) =>
        `<rect class="a-drop" ${delay(i * -0.7)} ${L} x="${x}" y="${y}" width="5" height="5"/>`).join('')}`,
  },

  // 안쪽으로 이어지는 문
  dungeon: {
    tone: 'plum',
    svg: () => times(6, (i) => {
      const w = 172 - i * 28;
      const h = 212 - i * 30;
      const x = 226 - w / 2;
      const y = 200 - h + i * -7;
      const s = i === 5 ? 5 : 10;
      const fill = i % 2 ? D : M;
      return `<path class="a-gate" ${delay(i * -0.45)} ${i === 5 ? L : fill}
        d="M${x} ${y + h}V${y + s * 2}h${s}v${-s}h${s}v${-s}h${w - s * 4}v${s}h${s}v${s}h${s}V${y + h}z"/>`;
    }),
  },

  // 위에서 내려다본 도로와 차
  nextcity: {
    tone: 'slate',
    svg: () => `
      <g transform="rotate(-16 200 90)">
        ${times(6, (c) => times(5, (r) => {
          const tall = (c * 3 + r * 5) % 4;
          return `<rect ${tall === 0 ? D : M} opacity="${tall === 2 ? 0.55 : 1}"
            x="${92 + c * 46}" y="${-48 + r * 46}" width="34" height="34"/>`;
        }))}
        ${[[0, 0], [1, -2.4], [1, -5.1], [2, -4.1]].map(([r, d]) =>
          `<rect class="a-drive-x" ${delay(d)} ${L} x="80" y="${-10.5 + r * 46}" width="12" height="5"/>`).join('')}
        ${[[2, -1.1], [3, -3.6]].map(([c, d]) =>
          `<rect class="a-drive-y" ${delay(d)} ${L} x="${129.5 + c * 46}" y="-60" width="5" height="12"/>`).join('')}
      </g>`,
  },

  // 조각이 모여 만들어지는 심장
  scrapheart: {
    tone: 'clay',
    svg: () => {
      const parts = [
        ['M150 62 L172 34 L196 38 L204 74 L168 88Z', M, -14, -10],
        ['M196 38 L218 54 L240 36 L236 78 L204 74Z', D, 0, -18],
        ['M240 36 L266 34 L286 62 L270 88 L236 78Z', M, 14, -10],
        ['M168 88 L204 74 L212 116 L186 118 L158 92Z', D, -16, 6],
        ['M204 74 L236 78 L228 118 L212 116Z', L, 0, 0],
        ['M236 78 L270 88 L278 92 L250 120 L228 118Z', D, 16, 6],
        ['M186 118 L212 116 L228 118 L250 120 L218 154Z', M, 0, 16],
      ];
      return parts.map(([d, f, x, y], i) =>
        `<path class="a-weld" style="--x:${x}px;--y:${y}px;animation-delay:${(i * 0.09).toFixed(2)}s" ${f}
          stroke="var(--f)" stroke-width="2.5" stroke-linejoin="round" d="${d}"/>`).join('');
    },
  },

  // 블랙홀과 원반
  arena: {
    tone: 'night',
    svg: () => `
      <g transform="rotate(-18 218 82)" fill="none">
        ${[[118, 34, 26], [98, 26, 18], [78, 19, 12]].map(([rx, ry, t], i) =>
          `<ellipse class="a-disc" style="animation-duration:${t}s" cx="218" cy="82" rx="${rx}" ry="${ry}"
            stroke="${i === 2 ? 'var(--l)' : 'var(--m)'}" stroke-width="${i === 2 ? 3 : 5}"
            stroke-dasharray="${i === 0 ? '90 26 40 18' : i === 1 ? '130 22' : '210 14'}"/>`).join('')}
        <circle ${D} cx="218" cy="82" r="43"/>
        <circle cx="218" cy="82" r="47" stroke="var(--l)" stroke-width="2"/>
        <path stroke="var(--l)" stroke-width="3" d="M140 82a78 19 0 0 0 156 0"/>
      </g>`,
  },

  // 자동차에서 로봇으로
  gear: {
    tone: 'slate',
    svg: () => `
      <rect ${D} x="120" y="146" width="220" height="3"/>
      <g class="a-bot">
        <rect class="b-body" ${M} x="172" y="96" width="92" height="34"/>
        <rect class="b-top" ${L} x="194" y="72" width="44" height="26"/>
        <rect class="b-l" ${D} x="180" y="122" width="24" height="24"/>
        <rect class="b-r" ${D} x="232" y="122" width="24" height="24"/>
        <rect class="b-arm1" ${M} x="164" y="104" width="10" height="16"/>
        <rect class="b-arm2" ${L} x="262" y="104" width="10" height="8"/>
      </g>`,
  },

  // 마주 선 두 진영
  battle: {
    tone: 'wine',
    svg: () => `
      <g class="a-army-l">${times(4, (c) => times(4, (r) =>
        `<rect ${L} opacity="${1 - (3 - c) * 0.2}" x="${128 + c * 19}" y="${22 + r * 21 + (c % 2) * 6}" width="11" height="11"/>`))}</g>
      <g class="a-army-r">${times(4, (c) => times(4, (r) =>
        `<circle ${M} opacity="${1 - c * 0.15}" cx="${236 + c * 20}" cy="${28 + r * 21 + (c % 2) * 6}" r="6.5"/>`))}</g>`,
  },

  // 세 개가 맞춰지는 보석판
  kings: {
    tone: 'moss',
    svg: () => {
      const map = ['ABCAB', 'BCABA', 'CLLLB', 'ABCAC'];
      const shape = { A: [M, 0], B: [D, 45], C: [M, 45], L: [L, 45] };
      return map.map((row, r) => [...row].map((k, c) => {
        const [fill, rot] = shape[k];
        const x = 150 + c * 36;
        const y = 24 + r * 36;
        const s = rot ? 19 : 22;
        const cls = k === 'L' ? `class="a-match" ${delay(c * 0.08)}` : '';
        return `<g transform="translate(${x} ${y}) rotate(${rot})"><rect ${cls} ${fill} x="${-s / 2}" y="${-s / 2}" width="${s}" height="${s}"/></g>`;
      }).join('')).join('');
    },
  },

  // 달려 나가는 차체와 바람
  metamorph: {
    tone: 'night',
    svg: () => `
      ${[[26, 90, -0.2], [48, 150, -1.1], [72, 60, -0.7], [100, 120, -1.6], [124, 80, -0.4], [146, 170, -1.3]].map(([y, w, d], i) =>
        `<rect class="a-wind" ${delay(d)} ${i % 2 ? D : M} x="330" y="${y}" width="${w}" height="5"/>`).join('')}
      <g class="a-hover">
        <path ${L} d="M148 104 L206 66 H268 L300 104Z"/>
        <path ${M} d="M206 66 H236 V104 H148Z"/>
        <path ${D} d="M168 104h30l-8 18h-22zM248 104h30v18h-22z"/>
      </g>`,
  },

  // 겹겹의 산과 해
  fantasy: {
    tone: 'pine',
    svg: () => `
      <circle class="a-sun" ${L} cx="222" cy="60" r="24"/>
      <path ${M} d="M70 200 L150 96 L176 122 L236 52 L300 130 L340 92 V200Z"/>
      <path ${D} d="M110 200 L196 118 L226 146 L270 104 L340 172 V200Z"/>
      <path ${L} opacity=".5" d="M236 52 L255 75 L240 72 L232 80 L222 68Z"/>`,
  },

  // 타오르는 불과 재
  ash: {
    tone: 'clay',
    svg: () => `
      <path ${D} class="a-flame" d="M222 8c10 34 52 48 52 92 0 32-24 50-52 50s-52-18-52-48c0-26 18-34 24-54 8 10 12 16 14 26 12-16 18-38 14-66z"/>
      <path ${M} class="a-flame" style="animation-delay:-.6s" d="M224 52c4 22 32 32 32 58 0 22-16 36-34 36s-34-12-34-32c0-18 12-24 16-36 6 6 8 10 10 16 8-10 12-24 10-42z"/>
      <path ${L} class="a-flame" style="animation-delay:-1.1s" d="M223 96c4 12 14 18 14 30s-6 18-15 18-15-6-15-16 10-14 16-32z"/>
      ${[[150, -0.3], [176, -2.1], [262, -1.2], [288, -3], [236, -3.6]].map(([x, d]) =>
        `<rect class="a-ember" ${delay(d)} ${L} x="${x}" y="150" width="4" height="4"/>`).join('')}`,
  },

  // 태엽 손잡이와 톱니
  windup: {
    tone: 'wine',
    svg: () => `
      <g class="a-cog">${times(10, (i) =>
        `<rect ${D} x="212" y="4" width="20" height="164" transform="rotate(${i * 18} 222 86)"/>`)}
        <circle ${D} cx="222" cy="86" r="68"/><circle fill="var(--f)" cx="222" cy="86" r="52"/></g>
      <g class="a-key">
        <rect ${M} x="216" y="86" width="12" height="62"/>
        <path fill="none" stroke="var(--l)" stroke-width="11" d="M222 84c-12-26-44-26-44-4s32 22 44 4c12 18 44 18 44-4s-32-22-44 4z"/>
      </g>`,
  },

  // 음파 탐지기에 잡힌 지느러미
  abyss: {
    tone: 'night',
    svg: () => `
      <g fill="none" stroke="var(--m)" stroke-width="1.5">
        ${[28, 54, 80, 106].map((r) => `<circle cx="222" cy="86" r="${r}"/>`).join('')}
        <path d="M112 86H332M222 -24V196"/>
      </g>
      <path class="a-sweep" ${M} opacity=".6" d="M222 86 L328 86 A106 106 0 0 0 297 11Z"/>
      ${[[262, 52, 0], [270, 116, -1.1], [190, 50, -3.9]].map(([x, y, d]) =>
        `<path class="a-blip" ${delay(d)} ${L} d="M${x - 11} ${y + 7}c3-9 9-15 19-17-3 6-2 12 3 17z"/>`).join('')}`,
  },

  // 불이 켜지고 꺼지는 창
  neoncity: {
    tone: 'plum',
    svg: () => {
      const b = [[120, 92, 30], [152, 54, 36], [190, 78, 28], [220, 26, 40], [262, 64, 30], [294, 42, 40]];
      return b.map(([x, y, w], i) => {
        const cols = Math.floor((w - 6) / 10);
        return `<rect ${i % 2 ? M : D} x="${x}" y="${y}" width="${w}" height="${200 - y}"/>` +
          times(cols, (c) => times(6, (r) => (i * 7 + c * 3 + r * 5) % 4 || y + r * 15 > 112 ? '' :
            `<rect class="a-window" ${delay(-((i * 5 + c * 3 + r) % 9))} ${L} x="${x + 6 + c * 10}" y="${y + 10 + r * 15}" width="5" height="7"/>`));
      }).join('');
    },
  },

  // 방 안에서 커지는 상자
  perspective: {
    tone: 'stone',
    svg: () => `
      <path ${M} d="M0 0 H320 L282 42 H172Z"/>
      <path ${D} d="M0 0 L172 42 V108 L0 200Z M320 0 L282 42 V108 L320 200Z"/>
      <path ${M} opacity=".5" d="M0 200 L172 108 H282 L320 200Z"/>
      <g class="a-cube">
        <path ${L} d="M212 84 h32 v32 h-32z"/>
        <path ${D} d="M244 84 l10 -8 v32 l-10 8z"/>
        <path ${M} d="M212 84 l10 -8 h32 l-10 8z"/>
      </g>`,
  },

  // 트랙을 도는 카트
  kart: {
    tone: 'moss',
    svg: () => {
      const p = 'M160 40 C160 8 204 12 220 30 S266 34 284 24 S316 54 296 76 S254 82 250 100 S214 134 182 120 S160 72 160 40Z';
      return `
        <path fill="none" stroke="var(--d)" stroke-width="30" d="${p}"/>
        <path fill="none" stroke="var(--m)" stroke-width="22" d="${p}"/>
        <path fill="none" stroke="var(--l)" stroke-width="1.5" stroke-dasharray="6 8" opacity=".7" d="${p}"/>
        ${[0, -1.1, -4.2].map((d, i) =>
          `<rect class="a-lap" style="offset-path:path('${p}');animation-delay:${d}s" ${i ? D : L} x="-7" y="-4" width="14" height="8"/>`).join('')}`;
    },
  },

  // 나무와 별, 불 켜진 쉼터
  forest: {
    tone: 'pine',
    svg: () => `
      ${[[136, 24], [170, 52], [206, 20], [250, 40], [288, 18], [304, 62]].map(([x, y], i) =>
        `<rect class="a-star" ${delay(i * -0.8)} ${L} x="${x}" y="${y}" width="4" height="4" transform="rotate(45 ${x + 2} ${y + 2})"/>`).join('')}
      ${[[146, 150, 1], [184, 150, 1.35], [296, 150, 1.5]].map(([x, y, s], i) =>
        `<path ${i === 1 ? M : D} d="M${x} ${y - 78 * s} l${26 * s} ${40 * s} h${-10 * s} l${18 * s} ${38 * s} h${-68 * s} l${18 * s} ${-38 * s} h${-10 * s}z"/>`).join('')}
      <path ${M} d="M212 116 L240 92 L268 116 V150 H212Z"/>
      <path ${D} d="M204 118 L240 86 L276 118 H266 L240 96 L214 118Z"/>
      <rect class="a-lamp" ${L} x="233" y="122" width="14" height="28"/>
      <rect ${D} x="0" y="150" width="320" height="50"/>`,
  },

  // 층층이 흐르는 컨베이어
  factory: {
    tone: 'stone',
    svg: () => `
      <svg x="132" y="0" width="188" height="200">${[16, 60, 104].map((y, i) => `
        <rect ${D} x="0" y="${y + 18}" width="190" height="7"/>
        ${times(7, (c) => `<circle ${M} cx="${14 + c * 27}" cy="${y + 30}" r="4"/>`)}
        <g class="${i % 2 ? 'a-belt-r' : 'a-belt-l'}">${times(7, (c) =>
          `<rect ${(c + i) % 3 ? M : L} x="${4 + c * 54}" y="${y}" width="18" height="18"/>`)}</g>`).join('')}
      </svg>
      <rect ${D} x="118" y="-10" width="16" height="152"/>`,
  },

  // 24칸 시계
  d24: {
    tone: 'wine',
    svg: () => `
      ${times(24, (i) => {
        const [x1, y1] = polar(226, 78, 66, i * 15);
        const [x2, y2] = polar(226, 78, i % 6 ? 55 : 48, i * 15);
        return `<path class="a-tick" ${delay(i)} stroke="var(--m)" stroke-width="5" d="M${x1} ${y1}L${x2} ${y2}"/>`;
      })}
      <circle ${D} cx="226" cy="78" r="39"/>
      <rect class="a-hand" ${L} x="223.5" y="46" width="5" height="36"/>
      <circle ${L} cx="226" cy="78" r="6"/>`,
  },

  // 끌려 도는 행성
  cosmos: {
    tone: 'slate',
    svg: () => {
      const e = (rx, ry) => `M${222 - rx} 82a${rx} ${ry} 0 1 0 ${rx * 2} 0a${rx} ${ry} 0 1 0 ${-rx * 2} 0`;
      return `<g transform="rotate(-24 222 82)">
        ${[[44, 30], [74, 50], [106, 72]].map(([a, b]) =>
          `<path fill="none" stroke="var(--m)" stroke-width="1.5" d="${e(a, b)}"/>`).join('')}
        <circle ${D} cx="222" cy="82" r="20"/>
        ${[[44, 30, 5, 7], [74, 50, 9, 15], [106, 72, 6, 27]].map(([a, b, r, t], i) =>
          `<circle class="a-lap" style="offset-path:path('${e(a, b)}');animation-duration:${t}s;animation-delay:${-t * (0.2 + i * 0.27)}s" ${i === 1 ? M : L} r="${r}"/>`).join('')}
      </g>`;
    },
  },

  // 끝없이 다가오는 액자
  zoom: {
    tone: 'plum',
    svg: () => `<g transform="translate(222 84)">${times(6, (i) =>
      `<g class="a-zoom" ${delay(i * -2)}><rect fill="none" stroke="${i % 3 ? 'var(--m)' : 'var(--l)'}" stroke-width="5"
        vector-effect="non-scaling-stroke" x="-60" y="-60" width="120" height="120"/></g>`)}</g>`,
  },

  // 그림이 정해지지 않은 게임
  plain: {
    tone: 'slate',
    svg: () => `
      <circle ${M} cx="250" cy="66" r="62"/>
      <rect class="a-hover" ${D} x="164" y="62" width="74" height="74"/>
      <rect class="a-hover" style="animation-delay:-1.5s" ${L} x="226" y="92" width="26" height="26"/>`,
  },
};

// 새 게임은 장르만 맞으면 어울리는 그림이 자동으로 붙습니다.
const BY_GENRE = {
  '배틀로얄': 'island',
  '던전 RPG': 'dungeon',
  '오픈월드': 'nextcity',
  '성장 액션': 'scrapheart',
  'FPS': 'arena',
  '액션': 'metamorph',
  'RPG': 'fantasy',
  '공포': 'windup',
  '도시': 'neoncity',
  '퍼즐': 'kings',
  '레이싱': 'kart',
  '생활·제작': 'forest',
  '시뮬레이션': 'd24',
  '체험': 'cosmos',
};

export function coverArt(game) {
  const name = [game.art, game.id, BY_GENRE[game.genre]].find((key) => Object.hasOwn(ART, key)) ?? 'plain';
  const { tone, svg } = ART[name];
  return {
    tone,
    svg: `<svg viewBox="0 0 320 200" preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">${svg()}</svg>`,
  };
}
