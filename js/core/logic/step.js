// 한 단계(풀이 한 수): 어떤 해법으로, 어디에 숫자를 확정하고 어떤 후보를 지웠는지, 판 위에 어떻게 그려 보일지.
// 힌트(그림 설명)·난이도 측정이 같이 쓴다.

/** @typedef {"A" | "B" | "C" | "D"} VisualGroup */
/** @typedef {"on" | "off" | "place" | "a" | "b" | "blocked" | "assumed-in" | "assumed-out"} CandidateRole */

/**
 * 판 위 그림(js/ui/hint-overlay.js가 그린다)
 * @typedef {{
 *   units: Array<{ unit: number, role: "focus" | "base" | "cover"; group?: VisualGroup }>,
 *   cells: Array<{ cell: number, role: "pattern" | "pivot" | "a" | "b" | "clue"; group?: VisualGroup, faint?: boolean }>,
 *   cands: Array<{ cell: number, digit: number, role: CandidateRole; group?: VisualGroup }>,
 *   links: Array<{ from: [number, number], to: [number, number], strong: boolean, faint?: boolean }>,
 * }} Visual
 *   group: 같은 근거 묶음에 색과 글자를 지정한다.
 *   units: 단위 외곽선 — focus: 살펴볼 단위 · base: 기준(근거가 있는 곳) · cover: 덮개(지우는 곳)
 *   cells: 칸 테두리 — pattern: 근거 칸 · pivot: 날개의 중심 · a/b: 두 묶음(ALS)
 *   cands: 칸 안 후보 — on: 근거 후보 · off: 지울 후보 · place: 확정할 숫자 · a/b: 두 색(색칠)
 *   blocked: 규칙·이전 후보 기록으로 이미 제외 · assumed-in/out: 현재 경우에만 들어가거나 빠짐
 *   links: 후보 사이 링크 — strong: 둘 중 하나는 참 · 아니면 함께 참일 수 없다
 *     faint: 맥락으로만 옅게(체인을 한 링크씩 볼 때 나머지 링크)
 */

/**
 * @typedef {{
 *   technique: string,
 *   placements: Array<[number, number]>,
 *   eliminations: Array<[number, number]>,
 *   cells: number[],
 *   digits: number[],
 *   detail: string,
 *   visual: Visual,
 *   chain?: Array<[number, number]>,
 *   nodes?: Array<{ cells: number[], digit: number }>,
 *   alsLinks?: number[],
 *   emptied?: number,
 *   petals?: Array<{ digit: number, cells: number[] }>,
 *   forcing?: import("./forcing.js").ForcingProof,
 *   forcingNet?: import("./forcing.js").NetProof,
 *   skLoop?: import("./sk-loop.js").SkProof,
 * }} Step
 *   placements: [칸, 숫자] 확정
 *   eliminations: [칸, 숫자] 후보 제거
 *   cells: 근거가 된 칸 · digits: 근거 숫자 · detail: 한 줄 설명(그림과 함께 보인다)
 *   chain: 체인 해법의 노드 순서 [칸, 숫자]
 *   nodes: 묶음 노드가 섞인 체인·고리의 노드 순서(묶음은 그중 한 칸에 숫자가 들어간다) — 링크는 강한 것부터 번갈아
 *   alsLinks: ALS 체인에서 이웃 묶음을 잇는 숫자(사슬 순서)
 *   emptied: 3D Medusa에서 한 색이 참이면 후보가 모두 막히는 빈칸(근거 칸 cells 밖에 있을 수 있다)
 */

/** @typedef {(effect: Pick<Step, "placements" | "eliminations">) => boolean} StepFilter */

/**
 * @typedef {{
 *   units?: Visual["units"],
 *   cells?: Visual["cells"],
 *   cands?: Visual["cands"],
 *   links?: Visual["links"],
 * }} VisualParts
 */

/**
 * @param {string} technique
 * @param {Partial<Omit<Step, "visual">> & { visual?: VisualParts }} parts
 * @returns {Step}
 */
export const makeStep = (technique, parts) => {
  const placements = parts.placements ?? [];
  const eliminations = dedupe(parts.eliminations ?? []);
  const v = parts.visual ?? {};
  // 확정·제거는 그림에 늘 들어간다. 근거 후보가 지울 후보와 겹치면 지울 후보로 보인다
  const marked = new Set([...placements, ...eliminations].map(([c, d]) => c * 10 + d));
  const cands = [
    ...(v.cands ?? []).filter(x => !marked.has(x.cell * 10 + x.digit)),
    ...eliminations.map(([cell, digit]) => ({ cell, digit, role: /** @type {const} */ ("off") })),
    ...placements.map(([cell, digit]) => ({ cell, digit, role: /** @type {const} */ ("place") })),
  ];
  return {
    technique,
    placements,
    eliminations,
    cells: [...new Set(parts.cells ?? [])],
    digits: [...new Set(parts.digits ?? [])].sort((a, b) => a - b),
    detail: parts.detail ?? "",
    visual: {
      units: uniqueBy(v.units ?? [], u => u.unit),
      cells: uniqueBy(v.cells ?? [], c => c.cell),
      cands: uniqueBy(cands, c => c.cell * 10 + c.digit),
      links: v.links ?? [],
    },
    ...(parts.chain ? { chain: parts.chain } : {}),
    ...(parts.nodes ? { nodes: parts.nodes } : {}),
    ...(parts.alsLinks ? { alsLinks: parts.alsLinks } : {}),
    ...(parts.emptied !== undefined ? { emptied: parts.emptied } : {}),
    ...(parts.petals ? { petals: parts.petals } : {}),
    ...(parts.forcing ? { forcing: parts.forcing } : {}),
    ...(parts.forcingNet ? { forcingNet: parts.forcingNet } : {}),
    ...(parts.skLoop ? { skLoop: parts.skLoop } : {}),
  };
};

/** 후보 목록 → 근거 후보(on) 그림 조각 */
export const onCands = (/** @type {Array<[number, number]>} */ list, role = /** @type {CandidateRole} */ ("on")) =>
  list.map(([cell, digit]) => ({ cell, digit, role }));

/**
 * @template T
 * @param {T[]} list
 * @param {(x: T) => number} key
 */
const uniqueBy = (list, key) => {
  const seen = new Set();
  return list.filter(x => {
    const k = key(x);
    if (seen.has(k)) return false;
    seen.add(k);
    return true;
  });
};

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
