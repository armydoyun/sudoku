// 한 단계(풀이 한 수): 어떤 해법으로, 어디에 숫자를 확정하고 어떤 후보를 지웠는지. 힌트·난이도 측정이 같이 쓴다.

/**
 * @typedef {{
 *   technique: string,
 *   placements: Array<[number, number]>,
 *   eliminations: Array<[number, number]>,
 *   cells: number[],
 *   digits: number[],
 *   detail: string,
 *   chain?: Array<[number, number]>,
 * }} Step
 *   placements: [칸, 숫자] 확정
 *   eliminations: [칸, 숫자] 후보 제거
 *   cells: 근거가 된 칸(강조용) · digits: 근거 숫자 · detail: 사람이 읽는 짧은 근거
 *   chain: 체인 해법의 노드 순서 [칸, 숫자]
 */

/**
 * @param {string} technique
 * @param {Partial<Step>} parts
 * @returns {Step}
 */
export const makeStep = (technique, parts) => ({
  technique,
  placements: parts.placements ?? [],
  eliminations: dedupe(parts.eliminations ?? []),
  cells: [...new Set(parts.cells ?? [])],
  digits: [...new Set(parts.digits ?? [])].sort((a, b) => a - b),
  detail: parts.detail ?? "",
  ...(parts.chain ? { chain: parts.chain } : {}),
});

/** @param {Array<[number, number]>} list */
const dedupe = list => {
  const seen = new Set();
  return list.filter(([c, d]) => {
    const k = c * 10 + d;
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};
