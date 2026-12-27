// 힌트 장면 계획(AICO-04C C1): 찾은 힌트 하나 → 카드에 보일 장면(frames)·장면 바의 단계(groups)·단계적 공개 장면 수(staged).
// DOM이 없다. 해법·설명은 core(js/core/hint.js·hint-explanation.js)가 만든 것을 그대로 부르고 장면 순서·묶음·문구만 정한다.
// 예전에는 장면 만들기가 해법 단계별 장면 수·단계적 공개 장면을 화면 변수에 남기고 장면 바 묶기가 그것을 읽었다 — 이제 한 계획 안에서 끝난다.
import { techniqueName, techniqueTier } from "../core/hint.js";
import { TIER_NAMES } from "../core/logic/index.js";
import { cellName, unitName } from "../core/logic/grid.js";
import { explainStepForDetail } from "../core/hint-explanation.js";

/** @typedef {import("../core/hint.js").Hint} Hint */
/** @typedef {import("../core/hint.js").Scene} Scene */
/** @typedef {import("../core/logic/step.js").Visual} Visual */
/** @typedef {import("./hint-timeline.js").TimelineGroup} TimelineGroup */
/** @typedef {{ title: string, text: string, visual: Visual, cands?: number[], examples?: number[][], part?: { title: string, detail: string } }} HintFrame */
/**
 * @typedef {{ frames: HintFrame[], groups: TimelineGroup[], staged: number }} HintPlan
 *   staged: 단계적 공개(설정 hintStaged)가 근거 앞에 둔 장면 수. 0보다 크면 마지막 장면 전에는 장면 바의 설명을 가린다
 */
/**
 * 장면 바·앞 단계 취소선을 읽는 데 필요한 힌트 상태(js/ui/play-hint.js의 보이는 힌트가 이 모양을 품는다)
 * @typedef {{ frames: HintFrame[], groups: TimelineGroup[], scenes: Scene[], scene: number, staged: number }} HintPlace
 */

const chipOf = (/** @type {string} */ id) => `${techniqueName(id)} · ${TIER_NAMES[techniqueTier(id)]}`;
/** @param {number[]} cells @returns {Visual} */
const focusCells = cells => ({
  units: [],
  cells: cells.map(cell => ({ cell, role: "pivot" })),
  cands: [],
  links: [],
});

/**
 * 5-2 단계별 힌트의 앞 장면. 기존 힌트 결과를 재사용하고 새 탐색은 하지 않는다. 장면 이름·본문·그림에는 숫자·칸·지울 후보를 담지 않는다
 * @param {Hint} hint @param {boolean} staged 설정 hintStaged @returns {HintFrame[]}
 */
const stagedIntro = (hint, staged) => {
  if ((hint.kind !== "step" && hint.kind !== "next") || !staged) return [];
  const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
  const names = [...new Set(scenes.map(scene => techniqueName(scene.step.technique)))].join(", ");
  /** @type {HintFrame[]} */
  const frames = [
    {
      title: "해법",
      text: `이번 한 수는 ${names}로 찾을 수 있어요. 어디를 살펴볼지 먼저 생각해 보고, 다음 장면으로 넘어가 보세요.`,
      visual: { units: [], cells: [], cands: [], links: [] },
    },
  ];
  const units = [
    ...new Set(
      scenes[0].step.visual.units.filter(mark => mark.role === "focus" || mark.role === "base").map(mark => mark.unit)
    ),
  ];
  if (units.length)
    frames.push({
      title: "살펴볼 곳",
      text: `${units.map(unitName).join(", ")}안을 살펴보세요. 아직 숫자와 칸은 알려 주지 않아요.`,
      visual: { units: units.map(unit => ({ unit, role: "focus" })), cells: [], cands: [], links: [] },
    });
  return frames;
};

/**
 * 장면 바의 단계: 시작 장면과 해법 한 단계(scene)마다 하나. 툴팁의 짧은 설명은 그 단계가 하는 일
 * @param {Hint} hint @param {HintFrame[]} frames @param {number} staged 단계적 공개 장면 수 @param {number[]} counts 해법 단계마다 만든 장면 수
 * @returns {TimelineGroup[]}
 */
const hintGroups = (hint, frames, staged, counts) => {
  if (hint.kind !== "step" && hint.kind !== "next") return [{ title: frames[0].title, detail: "", start: 0, count: 1 }];
  /** @type {TimelineGroup[]} */
  const groups = [];
  let start = 0;
  // 단계별 힌트: 해법 이름·살펴볼 곳 장면이 근거 앞에 온다(자세한 설명은 결론이 나오기 전까지 가린다)
  for (let k = 0; k < staged; k++) groups.push({ title: frames[k].title, detail: "", start: k, count: 1 });
  start = staged;
  if (hint.kind === "step") {
    groups.push({ title: "시작", detail: `${cellName(hint.cell)}에 들어갈 숫자 찾기`, start, count: 1 });
    start += 1;
  }
  const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
  scenes.forEach((scene, i) => {
    const { placements, eliminations, technique } = scene.step;
    const count = counts[i];
    const detail = placements.length
      ? placements.map(([c]) => `${cellName(c)}에 넣을 숫자`).join(", ")
      : `후보 ${eliminations.length}개 지우기`;
    // 긴 풀이(강제 네트)는 구간(첫 가정 · 분기 · 경우 1 · 경우 2 · 결론)마다 칸을 나눈다. 구간이 없는 장면은 앞 구간을 잇는다
    /** @type {TimelineGroup[]} */
    const parts = [];
    let current = "";
    for (let k = 0; k < count; k++) {
      const { part } = frames[start + k];
      const last = parts.at(-1);
      if (last && (!part || part.title === current)) last.count++;
      else {
        current = part?.title ?? "";
        parts.push({
          title: part ? `${chipOf(technique)} · ${part.title}` : chipOf(technique),
          detail: part ? part.detail : detail,
          start: start + k,
          count: 1,
          scene: i,
        });
      }
    }
    groups.push(...parts);
    start += count;
  });
  return groups;
};

/**
 * 찾은 힌트의 장면 계획. 같은 힌트·판·옵션이면 같은 계획이다(설정은 부르는 쪽이 읽어 넘긴다)
 * @param {Hint} hint
 * @param {number[]} board 힌트를 찾은 판(설명 장면이 지금 숫자를 읽는다)
 * @param {{ practice: boolean, staged: boolean, detail: import("../app/settings.js").Settings["hintDetail"] }} o
 *   practice: 해법 연습 판(틀린 숫자·메모 안내의 말) · staged: 단계적 공개(설정 hintStaged) · detail: 자세히/요약(설정 hintDetail)
 * @returns {HintPlan}
 */
export const planHint = (hint, board, { practice, staged, detail }) => {
  const names = (/** @type {number[]} */ cells) => cells.map(cellName).join(", ");
  /** @param {HintFrame[]} frames @returns {HintPlan} */
  const single = frames => ({ frames, groups: hintGroups(hint, frames, 0, []), staged: 0 });
  if (hint.kind === "mistake")
    return single([
      {
        title: practice ? "입력 확인" : "틀린 숫자",
        text: practice
          ? `${names(hint.cells)}의 입력은 이번 연습에서 찾는 한 수와 달라요. 지우기를 누르면 지워요.`
          : `${names(hint.cells)}의 숫자가 정답과 달라요. 지우기를 누르면 지워요.`,
        visual: focusCells(hint.cells),
      },
    ]);
  // 빈칸을 모두 일부러 비운 판(메모 모두 지우기 직후): 메모가 틀린 것이 아니라 힌트가 쓸 후보가 없다. 힌트 횟수에 세지 않는다
  if (hint.kind === "notes" && hint.cleared)
    return single([
      {
        title: "메모가 모두 비어 있어요",
        text: "모든 빈칸의 메모를 일부러 비워 둔 상태라 힌트가 쓸 후보가 없어요. 메모 해제를 누르면 빈칸을 아직 메모하지 않은 칸으로 되돌리고(자동 후보 보기가 꺼져 있으면 판은 그대로 보여요), 힌트를 다시 누르면 이어서 알려 줘요. 이 안내는 힌트 횟수에 세지 않아요.",
        visual: focusCells([]),
      },
    ]);
  if (hint.kind === "notes")
    return single([
      {
        title: "메모 확인",
        text: practice
          ? `${names(hint.cells)}에서 이번 해법으로 바꿀 수 있는 후보 이외의 메모가 바뀌었어요. 고치기를 누르면 원래 후보를 채워요.`
          : `${names(hint.cells)}의 메모에 정답이 빠져 있어요. 고치기를 누르면 후보를 다시 채워요.`,
        visual: focusCells(hint.cells),
      },
    ]);
  // 고른 칸이 바로 정해지지 않을 때: 숫자·후보·다른 칸을 싣지 않는다(그림은 고른 칸 테두리만). 힌트 횟수에 세지 않는다
  if (hint.kind === "wait")
    return single([
      {
        title: "고른 칸",
        text: "이 칸은 아직 바로 정해지지 않아요. ‘다음 숫자’를 누르면 지금 찾을 수 있는 숫자를 알려 줘요. 이 안내는 힌트 횟수에 세지 않아요.",
        visual: focusCells([hint.cell]),
      },
    ]);
  if (hint.kind === "reveal")
    return single([
      {
        title: "답 보기",
        text: `${cellName(hint.cell)}에서 막혔다면 답을 넣고 이어서 풀 수 있어요.`,
        visual: focusCells([hint.cell]),
      },
    ]);
  const stagedFrames = stagedIntro(hint, staged);
  const scenes = hint.kind === "step" ? hint.scenes : [hint.scene];
  const intro =
    hint.kind === "step"
      ? [
          {
            title: hint.picked ? "고른 칸" : "다음 숫자",
            text: `${cellName(hint.cell)}의 숫자를 찾을 수 있어요. ${hint.techniques.map(techniqueName).join(", ")}의 근거를 차례로 살펴볼게요.`,
            visual: focusCells([hint.cell]),
          },
        ]
      : [];
  // 자세히는 추론을 따라가고, 요약은 핵심 규칙과 현재 판의 근거를 먼저 보여 준다.
  const perScene = scenes.map(scene =>
    explainStepForDetail(scene, board, detail).map(frame => ({
      ...frame,
      title: chipOf(scene.step.technique),
      cands: scene.cands,
    }))
  );
  const frames = [...stagedFrames, ...intro, ...perScene.flat()];
  return {
    frames,
    groups: hintGroups(
      hint,
      frames,
      stagedFrames.length,
      perScene.map(list => list.length)
    ),
    staged: stagedFrames.length,
  };
};

/** 마지막(결과) 장면인가 @param {HintPlace} state */
export const atLastFrame = state => state.scene === state.frames.length - 1;

/**
 * 장면 바에 보일 단계. 단계적 공개 힌트는 결론(마지막 장면) 전에는 설명(툴팁·읽기)에 다음 장면의 칸·결과를 싣지 않는다
 * @param {HintPlace} state @returns {TimelineGroup[]}
 */
export const timelineGroups = state =>
  state.staged > 0 && !atLastFrame(state) ? state.groups.map(g => ({ ...g, detail: "" })) : state.groups;

/** 지금 장면이 속한 단계(장면 바의 칸 번호), 없으면 -1 @param {HintPlace} state */
export const groupIndex = state =>
  state.groups.findIndex(g => state.scene >= g.start && state.scene < g.start + g.count);

/**
 * 다음 숫자 힌트에서 지금 장면보다 앞 단계들이 지운 후보: 칸 → 숫자 비트.
 * 뒤 단계는 이 후보가 없다고 보고 푼다. 판에 옅은 취소선으로 표시하고 메모는 마지막 적용 때 바꾼다.
 * @param {HintPlace | null} state @returns {Map<number, number>}
 */
export const carriedEliminations = state => {
  const out = new Map();
  if (!state) return out;
  const at = state.groups[groupIndex(state)]?.scene ?? -1;
  state.scenes.forEach((scene, k) => {
    if (k >= at) return;
    for (const [c, d] of scene.step.eliminations) out.set(c, (out.get(c) ?? 0) | (1 << (d - 1)));
  });
  return out;
};

/**
 * 자세히/요약을 바꾼 뒤 이어서 볼 장면: 같은 해법 단계의 처음으로(자세히는 긴 단계를 구간으로 나누므로 칸 번호가 아니라 단계로 맞춘다).
 * 단계 끝에 있었으면 그 단계의 끝으로. 맞출 단계가 없으면 처음 장면
 * @param {HintPlace} before 바꾸기 전 힌트 @param {TimelineGroup[]} groups 바꾼 계획의 단계 @returns {number}
 */
export const sameStepScene = (before, groups) => {
  const group = groupIndex(before);
  const currentGroup = group >= 0 ? before.groups[group] : null;
  const stepGroups = (/** @type {TimelineGroup[]} */ list) => list.filter(g => g.scene === currentGroup?.scene);
  const end = stepGroups(before.groups).at(-1);
  const wasStepEnd = Boolean(end && before.scene === end.start + end.count - 1);
  const target = currentGroup ? stepGroups(groups) : [];
  const last = target.at(-1);
  if (!last) return 0;
  return wasStepEnd ? last.start + last.count - 1 : target[0].start;
};
