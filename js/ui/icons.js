// 아이콘: 직접 그린 선 아이콘(24×24 격자, 선만, 각진 끝). 이모지·글자 기호는 아이콘으로 쓰지 않는다.
// 색은 글자색(currentColor)을, 크기는 글자 크기를 따른다(css/base.css .icon). tetri-sharp와 같은 아이콘 묶음에서 필요한 것만 가져왔다.

const SVG_NS = "http://www.w3.org/2000/svg";

/** 이름 → SVG 요소 목록 [태그, 속성] */
export const ICONS = Object.freeze({
  sliders: [
    ["path", { d: "M4 6h9M17 6h3M4 12h3M11 12h9M4 18h11M19 18h1" }],
    ["circle", { cx: 15, cy: 6, r: 2 }],
    ["circle", { cx: 9, cy: 12, r: 2 }],
    ["circle", { cx: 17, cy: 18, r: 2 }],
  ],
  play: [["path", { d: "M8 5.5v13L18.5 12z" }]],
  // 목록으로(첫 화면): 점과 줄 셋. 더 보기: 점 셋
  list: [["path", { d: "M4 6.5h2M9.5 6.5H20M4 12h2M9.5 12H20M4 17.5h2M9.5 17.5H20" }]],
  more: [
    ["circle", { cx: 5.5, cy: 12, r: 1.5 }],
    ["circle", { cx: 12, cy: 12, r: 1.5 }],
    ["circle", { cx: 18.5, cy: 12, r: 1.5 }],
  ],
  // 이 판: 3×3 상자 판
  board: [["path", { d: "M4 4h16v16H4zM9.5 4v16M14.5 4v16M4 9.5h16M4 14.5h16" }]],
  pause: [["path", { d: "M9 5.5v13M15 5.5v13" }]],
  restart: [["path", { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4" }]],
  close: [["path", { d: "M6 6l12 12M18 6 6 18" }]],
  plus: [["path", { d: "M12 5v14M5 12h14" }]],
  chart: [["path", { d: "M5 19v-8M10 19V5M15 19v-6M20 19V9M3.5 19h17" }]],
  trophy: [
    [
      "path",
      { d: "M8 4h8v5a4 4 0 0 1-8 0zM8 6H5.5a2.5 2.5 0 0 0 2.5 4M16 6h2.5a2.5 2.5 0 0 1-2.5 4M12 13v4M9 20h6M10 17h4" },
    ],
  ],
  "arrow-left": [["path", { d: "M19 12H5M11 6l-6 6 6 6" }]],
  "arrow-right": [["path", { d: "M5 12h14M13 6l6 6-6 6" }]],
  "arrow-up": [["path", { d: "M12 19V5M6 11l6-6 6 6" }]],
  "arrow-down": [["path", { d: "M12 5v14M6 13l6 6 6-6" }]],
  "chevron-down": [["path", { d: "M6.5 9.5 12 15l5.5-5.5" }]],
  "chevron-right": [["path", { d: "M9.5 6.5 15 12l-5.5 5.5" }]],
  // 끝으로 건너뛰기(힌트 결과 장면으로)
  "skip-end": [["path", { d: "M5 6.5 10.5 12 5 17.5M11 6.5l5.5 5.5-5.5 5.5M19.5 6v12" }]],
  // 힌트: 전구
  bulb: [
    ["path", { d: "M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z" }],
  ],
  check: [["path", { d: "M5.5 12.5 10 17l8.5-9.5" }]],
  // 오늘의 퍼즐 달력의 도장: 날짜를 두르는 동그라미
  stamp: [["circle", { cx: 12, cy: 12, r: 11 }]],
  // 고정(보관함 맨 위에 두기)·즐겨찾기(완료한 퍼즐의 원본 보존)
  pin: [["path", { d: "M9 4h6l-.8 5.5L17.5 13h-11l3.3-3.5zM12 13v7" }]],
  star: [["path", { d: "M12 3.5l2.6 5.5 6 .8-4.4 4.1 1.1 5.9L12 16.9l-5.3 2.9 1.1-5.9-4.4-4.1 6-.8z" }]],
  lock: [
    ["path", { d: "M5 11h14v9H5z" }],
    ["path", { d: "M8 11V8a4 4 0 0 1 8 0v3" }],
  ],
  // 색칠: 붓
  paint: [["path", { d: "M14.5 4.5l5 5-7.5 7.5-5-5zM7 12l-2.5 2.5c-1 1-1 3 0 4l1.5 1.5c1 1 3 1 4 0L12.5 17" }]],
  // 공유: 상자에서 위로 나가는 화살표
  share: [["path", { d: "M12 3.5v11M7.5 8 12 3.5 16.5 8M5 12.5V20h14v-7.5" }]],
  print: [["path", { d: "M7 8V3h10v5M7 17H4V8h16v9h-3M7 14h10v7H7zM7 11h1" }]],
  // 저장 경고: 세모와 느낌표(저장하지 못했거나 다른 탭과 엇갈림)
  alert: [["path", { d: "M12 3.5 2.5 20h19zM12 9.5v5M12 16.5v1.5" }]],
  // 내려받기·올리기: 화살표와 받침(백업 파일 내보내기·가져오기)
  download: [["path", { d: "M12 3.5v11M7.5 10 12 14.5 16.5 10M5 17v3h14v-3" }]],
  upload: [["path", { d: "M12 14.5v-11M7.5 8 12 3.5 16.5 8M5 17v3h14v-3" }]],
  undo: [["path", { d: "M9 7.5H4.5V3M4.8 7.3A8 8 0 1 1 4.5 15" }]],
  // 다시 하기: 되돌리기를 좌우로 뒤집은 모양
  redo: [["path", { d: "M15 7.5h4.5V3M19.2 7.3A8 8 0 1 0 19.5 15" }]],
  help: [
    ["circle", { cx: 12, cy: 12, r: 8.5 }],
    ["path", { d: "M9.6 9.6a2.5 2.5 0 1 1 3.4 2.3c-.6.3-1 .8-1 1.4v.7M12 16.6v.4" }],
  ],
  keyboard: [
    ["rect", { x: 3, y: 6.5, width: 18, height: 11, rx: 2 }],
    ["path", { d: "M7 10h.01M10 10h.01M13 10h.01M16 10h.01M8 14h8" }],
  ],
  edit: [["path", { d: "M4 20h4L19 9l-4-4L4 16v4zM13.5 6.5l4 4" }]],
  // 지우기: 45° 기운 지우개(아래 1/3이 고무)와 바닥선 — 편집(연필)과 같은 기울기·굵기
  erase: [["path", { d: "M13 4l7 7-9 9-7-7zM8.5 8.5l7 7M14 20h6" }]],
  hash: [["path", { d: "M9.5 4 8 20M16 4l-1.5 16M4.5 9h16M3.5 15h16" }]],
  // 보기: 눈
  eye: [
    ["path", { d: "M2.5 12S6 6 12 6s9.5 6 9.5 6-3.5 6-9.5 6-9.5-6-9.5-6z" }],
    ["circle", { cx: 12, cy: 12, r: 2.5 }],
  ],
  // 다음 한 수: 지금 자리에서 한 걸음
  "next-step": [
    ["circle", { cx: 5, cy: 12, r: 2.5 }],
    ["path", { d: "M11 12h9M14.5 6 20.5 12l-6 6" }],
  ],
  // 가설: 한 자리에서 갈라지는 두 길
  hypothesis: [
    ["circle", { cx: 6.5, cy: 5.5, r: 2 }],
    ["circle", { cx: 17.5, cy: 5.5, r: 2 }],
    ["path", { d: "M12 21v-6.5L6.5 9.5v-2M12 14.5l5.5-5v-2" }],
  ],
  // 범위 선택: 한 줄의 세 칸(행·열), 상자, 판 전체
  "select-row": [
    ["rect", { x: 3.5, y: 8.5, width: 17, height: 7 }],
    ["path", { d: "M9 8.5v7M15 8.5v7" }],
  ],
  "select-col": [
    ["rect", { x: 8.5, y: 3.5, width: 7, height: 17 }],
    ["path", { d: "M8.5 9h7M8.5 15h7" }],
  ],
  "select-box": [
    ["rect", { x: 5.5, y: 5.5, width: 13, height: 13 }],
    ["path", { d: "M12 5.5v13M5.5 12h13" }],
  ],
  "select-all": [
    ["path", { d: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4" }],
    ["rect", { x: 8.5, y: 8.5, width: 7, height: 7 }],
  ],
  // 조건에 맞는 칸 고르기: 모서리 틀과 체크
  "select-match": [["path", { d: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M8 12.5l3 3 5.5-6.5" }]],
  // 메모 빼기: 연필과 빼기(−)
  "note-remove": [["path", { d: "M4 18h3.5L17.5 8 14 4.5 4 14.5V18zM14.5 18H20" }]],
  // 풀이 도구·이 판 창: 후보 전체 채우기(아홉 점), 고른 칸 채우기(모서리 틀과 점), 다시 계산, 메모 해제
  "notes-fill": [
    ["rect", { x: 4, y: 4, width: 16, height: 16 }],
    ["path", { d: "M8 8h.01M12 8h.01M16 8h.01M8 12h.01M12 12h.01M16 12h.01M8 16h.01M12 16h.01M16 16h.01" }],
  ],
  "select-fill": [
    ["path", { d: "M4 8V4h4M16 4h4v4M20 16v4h-4M8 20H4v-4M9 9h.01M15 9h.01M9 15h.01M15 15h.01M12 12h.01" }],
  ],
  recalculate: [["path", { d: "M4.5 10a8 8 0 0 1 14-3M19 3.5V8h-4.5M19.5 14a8 8 0 0 1-14 3M5 20.5V16h4.5" }]],
  "note-unset": [["path", { d: "M4 20h4L19 9l-4-4L4 16zM4 4l16 16" }]],
  // 체크포인트: 깃발(저장) · 지난 시각(그 자리로)
  flag: [["path", { d: "M6 21V4h12l-3 4.5 3 4.5H6" }]],
  history: [["path", { d: "M4.5 12a7.5 7.5 0 1 0 2.2-5.3M4.5 4.5v4h4M12 8v4.5l3 2" }]],
  // 다른 판: 엇갈리는 두 화살표 · 보관: 뚜껑 있는 상자 · 복사: 겹친 두 장 · 삭제: 휴지통
  shuffle: [["path", { d: "M4 7h3.5l9 10H20M4 17h3.5l9-10H20M17 4l3 3-3 3M17 14l3 3-3 3" }]],
  archive: [["path", { d: "M3.5 4.5h17v4h-17zM5 8.5V20h14V8.5M9.5 12.5h5" }]],
  copy: [["path", { d: "M9 9h11v11H9zM15 9V4H4v11h5" }]],
  trash: [["path", { d: "M4.5 7h15M9.5 7V4h5v3M6.5 7l1 13h9l1-13M10 11v5.5M14 11v5.5" }]],
  // 후보 강조: 여러 숫자 함께, 후보 개수를 가리지 않음, 후보가 2개·3개인 칸
  "notes-multi": [
    ["rect", { x: 4, y: 4, width: 11, height: 11 }],
    ["path", { d: "M19.5 9v10.5H9" }],
  ],
  "notes-all": [
    ["rect", { x: 4, y: 4, width: 16, height: 16 }],
    [
      "path",
      {
        d: "M8.5 8.5h.01M12 8.5h.01M15.5 8.5h.01M8.5 12h.01M12 12h.01M15.5 12h.01M8.5 15.5h.01M12 15.5h.01M15.5 15.5h.01",
      },
    ],
  ],
  "notes-2": [
    ["rect", { x: 4, y: 4, width: 16, height: 16 }],
    ["path", { d: "M9 12h.01M15 12h.01" }],
  ],
  "notes-3": [
    ["rect", { x: 4, y: 4, width: 16, height: 16 }],
    ["path", { d: "M8.5 15h.01M12 9h.01M15.5 15h.01" }],
  ],
  // 다중 선택: 칸 셋과 더하기(+)
  "multi-select": [
    ["rect", { x: 4, y: 4, width: 6.5, height: 6.5 }],
    ["rect", { x: 13.5, y: 4, width: 6.5, height: 6.5 }],
    ["rect", { x: 4, y: 13.5, width: 6.5, height: 6.5 }],
    ["path", { d: "M13.5 16.75h6.5M16.75 13.5v6.5" }],
  ],
  // 마우스 좌클릭: 왼쪽 버튼만 안쪽 사각형 선으로 강조
  "mouse-left": [
    ["rect", { x: 6, y: 3, width: 12, height: 18, rx: 6 }],
    ["path", { d: "M6 10h12M12 3v7" }],
    ["rect", { x: 8.5, y: 5.5, width: 1.5, height: 2.5 }],
  ],
  // 마우스 우클릭: 오른쪽 버튼만 강조
  "mouse-right": [
    ["rect", { x: 6, y: 3, width: 12, height: 18, rx: 6 }],
    ["path", { d: "M6 10h12M12 3v7" }],
    ["rect", { x: 14, y: 5.5, width: 1.5, height: 2.5 }],
  ],
});

/** @typedef {keyof typeof ICONS} IconName */

/**
 * @param {IconName} name
 * @param {{ label?: string, className?: string }} [options]  label이 있으면 화면 읽기 프로그램이 읽는다(없으면 장식)
 * @returns {SVGSVGElement}
 */
export const icon = (name, { label, className } = {}) => {
  const parts = /** @type {ReadonlyArray<[string, Record<string, string | number>]>} */ (
    /** @type {unknown} */ (ICONS[name])
  );
  if (!parts) throw new Error(`아이콘이 없습니다: ${name}`);
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("class", `icon${className ? ` ${className}` : ""}`);
  if (label) {
    svg.setAttribute("role", "img");
    svg.setAttribute("aria-label", label);
  } else {
    svg.setAttribute("aria-hidden", "true");
    svg.setAttribute("focusable", "false");
  }
  for (const [tag, attrs] of parts) {
    const el = document.createElementNS(SVG_NS, tag);
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, String(v));
    svg.append(el);
  }
  return svg;
};

/** HTML에 적어 둔 <span data-icon="이름"></span> 자리를 SVG로 바꾼다. */
export const hydrateIcons = (root = document) => {
  for (const slot of root.querySelectorAll("[data-icon]")) {
    const name = /** @type {keyof typeof ICONS} */ (slot.getAttribute("data-icon"));
    slot.replaceWith(icon(name));
  }
};
