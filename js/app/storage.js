// 이 브라우저에 저장(localStorage). 사생활 보호 창·저장 공간 부족 등으로 실패해도 게임은 그대로 돈다.
// 게임의 저장은 js/app/store.js(저장 세션: 상태·revision·탭 충돌·여러 키 전환)를 거친다. 여기는 키 이름과 읽기 분류만.

export const KEYS = Object.freeze({
  settings: "sudoku.settings",
  records: "sudoku.records",
  current: "sudoku.current",
  library: "sudoku.library",
  practice: "sudoku.practice",
  /** 따라 하며 배우기 단계마다 푸는 중인 판(sudoku.tutorial.<단계 ID>) — 일반 해법 연습 칸과 따로(설계 §7-4) */
  tutorial: "sudoku.tutorial",
  techniqueTier: "sudoku.techniqueTier",
  course: "sudoku.course",
  /** 끝낸 풀이 시도 ID(최근 것만) — 같은 시도의 완료를 두 번 세지 않는다 */
  attempts: "sudoku.attempts",
  /** 완료 이력(최근 시도 요약, S08 6-1) — 집계(sudoku.records)와 별개이며 지워도 집계·업적·끝낸 시도 ID는 그대로 */
  history: "sudoku.history",
  /** 완료한 퍼즐의 즐겨찾기(원본 격자 기준, S08 8-08) — 이력 정리·보관함과 독립 */
  favorites: "sudoku.favorites",
  /** 해법별 학습 요약(독립 성공·도움 받은 성공 횟수, S09 7-2) — "연습함"(sudoku.practice.<해법>의 practiced)과 따로 쌓는다 */
  skills: "sudoku.skills",
  /** 풀던 해법 퀴즈 한 라운드(답한 문제의 판정·보기 포함, S10 7-5) */
  quiz: "sudoku.quiz",
  /** 받은 도전 기록(판 식별자 → { t, h }, js/app/challenges.js). 저장 세션을 거치지 않고 백업에 담지 않는다 */
  challenge: "sudoku.challenge",
  /** 판 저장본 v4로 옮기기 전의 v3 판 저장본(한 번만 남긴다, 백업에 담지 않는다) */
  legacy: "sudoku.legacy.v3",
  /** 읽기 revision { n, tab }: 저장 세션을 거친 쓰기마다 n이 늘고, tab은 쓴 탭 */
  rev: "sudoku.rev",
  /** 여러 키를 한 번에 바꾸는 전환의 저널(쓰는 동안만 있다) */
  journal: "sudoku.journal",
  /** 읽지 못한 원문(손상된 JSON·일부만 읽힌 판·옛 저널)을 덮어쓰기 전에 따로 남긴 것 */
  unreadable: "sudoku.unreadable",
});

/**
 * 읽은 결과: 없음 · 읽음 · 손상(JSON이 아님) · 거부(저장소를 열 수 없음)
 * @typedef {{ state: "missing" | "ok" | "corrupt" | "denied", value: unknown, text: string | null }} ReadResult
 */

/**
 * 저장된 글자를 값으로
 * @param {string | null} text
 * @returns {ReadResult}
 */
export const parseStored = text => {
  if (text === null) return { state: "missing", value: null, text };
  try {
    return { state: "ok", value: JSON.parse(text), text };
  } catch {
    return { state: "corrupt", value: null, text };
  }
};

/** 이 페이지의 localStorage. 브라우저가 막았으면(SecurityError) null */
export const storageArea = () => {
  try {
    const area = window.localStorage;
    area.getItem("sudoku.settings");
    return area;
  } catch {
    return null;
  }
};

/**
 * @param {string} key
 * @returns {ReadResult}
 */
export const read = key => {
  /** @type {string | null} */
  let text;
  try {
    text = localStorage.getItem(key);
  } catch {
    return { state: "denied", value: null, text: null };
  }
  return parseStored(text);
};

/**
 * @param {string} key
 * @returns {unknown} 저장된 값(없거나 읽을 수 없으면 null)
 */
export const load = key => read(key).value;

/**
 * @param {string} key
 * @param {unknown} value  null이면 지운다
 * @returns {boolean} 저장했는가
 */
export const save = (key, value) => {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
};
