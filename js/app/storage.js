// 이 브라우저에 저장(localStorage). 사생활 보호 창·저장 공간 부족 등으로 실패해도 게임은 그대로 돈다.

export const KEYS = Object.freeze({
  settings: "sudoku.settings",
  records: "sudoku.records",
  current: "sudoku.current",
  library: "sudoku.library",
  practice: "sudoku.practice",
  techniqueTier: "sudoku.techniqueTier",
  course: "sudoku.course",
  /** 판 저장본 v4로 옮기기 전의 v3 판 저장본(한 번만 남긴다, 백업에 담지 않는다) */
  legacy: "sudoku.legacy.v3",
});

/**
 * @param {string} key
 * @returns {unknown} 저장된 값(없거나 읽을 수 없으면 null)
 */
export const load = key => {
  try {
    const text = localStorage.getItem(key);
    return text === null ? null : JSON.parse(text);
  } catch {
    return null;
  }
};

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
