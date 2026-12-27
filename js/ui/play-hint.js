// 힌트 세션(AICO-04C C2): 힌트 탐색 요청(번호·취소·찾는 중인 종류)과 보이는 힌트(계획·장면·근거 보기·흐린 칸),
// 힌트 횟수를 센 판 상태의 단일 소유자. DOM이 없다. 화면(카드·판)·안내 글·render·저장·포커스는 부르는 쪽(js/ui/game.js)이 쥔다.
// 보이는 힌트는 얼린 객체다 — 밖에서는 읽기만 하고, 장면 이동·근거 보기·다시 계획은 아래 명령이 새 객체로 바꾼다.
// 소유 경계: 세션이 쥐는 것(보이는 힌트 객체, 그 view·selection, frames·groups 배열과 각 장면·단계 객체와 part, scenes 배열,
// 흐린 칸)은 받을 때 한 번 복사해 얼리거나(open·replan) 감춘다(ghost·isGhosted) — 넘긴 쪽이 원본을 바꿔도, 읽은 쪽이 바꾸려 해도
// 세션 상태는 그대로다. core에서 빌려 온 것(hint, scenes의 각 단계, 장면의 visual·cands·examples)은 복사·동결하지 않는 읽기 전용
// 참조다 — core 힌트 객체를 얼리지 않고, 읽을 때마다 깊은 복사하지 않는다. 장면 배열의 정체는 장면을 옮겨도 그대로다(카드 측정 캐시).
// 힌트를 판에 적용하는 일(applyHint, C3)도 여기 있다: core의 판 조작을 부르고 실제로 바뀐 개수로 안내 글을 만든다.
import { isAbort, requestHint } from "../app/generate-client.js";
import { applyHintStep, clearCells, logicalCandidates, resetNotes, unsetNotes } from "../core/game.js";
import { repairPracticeNotes } from "../core/practice.js";
import { cellName } from "../core/logic/grid.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {import("../core/game.js").PlayView} PlayView */
/** @typedef {import("../core/hint.js").Hint} Hint */
/** @typedef {"digit" | "step" | "cell"} HintType */
/**
 * @typedef {Readonly<import("./play-hint-frames.js").HintPlan & {
 *   type: HintType, hint: Hint, revision: string, scenes: Array<import("../core/hint.js").Scene>,
 *   scene: number, view: PlayView, showEvidence: boolean }>} ShownHint
 *   revision: 힌트를 찾은 판의 숫자·메모 의도(noteRevision). 적용할 때 달라져 있으면 적용하지 않는다 ·
 *   view: 힌트를 열기 직전의 탐색 맥락 — 힌트를 보는 중 떠나도 이것을 저장하고, 닫을 때 선택을 되돌린다 ·
 *   frames·groups·staged: 장면 계획(js/ui/play-hint-frames.js) · scenes: 해법 단계(장면 바의 칸은 group.scene으로 가리킨다)
 */
/**
 * 요청 하나의 끝(settle에 한 번 넘긴다): found(이 힌트를 보인다) · none(힌트가 없거나 그사이 판·상태가 바뀌었다 — 찾는 중 표시만 지운다) ·
 * failed(계산 실패 — 다시 시도 안내). 취소됐거나 더 새 요청이 있으면 settle을 부르지 않는다(표시는 취소한 쪽·새 요청이 쥔다)
 * @typedef {{ status: "found", hint: Hint } | { status: "none" } | { status: "failed" }} HintOutcome
 */
/**
 * 얼린 배열(바꾸려 하면 TypeError). 타입은 기존 계획·힌트 타입(가변 배열)을 그대로 쓴다 — 바꾸지 않는 약속은 실행 중 동결이 지킨다
 * @template T @param {T[]} list @returns {T[]}
 */
const frozenList = list => /** @type {T[]} */ (Object.freeze(list));
/**
 * 장면 계획을 세션 소유로 받는다: 배열과 장면·단계 객체(장면의 part 포함)를 한 층 복사해 얼린다.
 * 장면의 visual·cands·examples는 core가 만든 읽기 전용 참조라 그대로 둔다
 * @param {import("./play-hint-frames.js").HintPlan} plan @returns {import("./play-hint-frames.js").HintPlan}
 */
const ownPlan = ({ frames, groups, staged }) => ({
  frames: frozenList(
    frames.map(frame => Object.freeze(frame.part ? { ...frame, part: Object.freeze({ ...frame.part }) } : { ...frame }))
  ),
  groups: frozenList(groups.map(group => Object.freeze({ ...group }))),
  staged,
});

/**
 * @param {{ request?: (type: HintType, g: Game, signal: AbortSignal, cell?: number) => Promise<Hint | null> }} [o]
 *   request: 힌트 계산(기본 Worker 요청 js/app/generate-client.js requestHint — 시험은 가짜)
 */
export const createHintSession = ({ request = requestHint } = {}) => {
  /** @type {ShownHint | null} */
  let shown = null;
  /** 요청 번호: 새 요청·취소마다 늘어 늦은 결과를 버린다 */
  let ticket = 0;
  /** 진행 중인 요청의 취소(닫거나 판이 바뀌면 Worker 계산도 멈춘다) @type {AbortController | null} */
  let abort = null;
  /** @type {HintType | null} 지금 찾는 중인 힌트 종류 */
  let finding = null;
  /** 마지막으로 힌트 횟수를 센 판 상태(같은 판에서 다시 열거나 전환할 때 중복 증가 방지) */
  let counted = "";
  /** 흐린 후보를 그린 칸(내 메모를 잠시 가린다). 밖에 내주지 않는다(isGhosted) @type {Set<number>} */
  let ghosted = new Set();
  /** @param {Partial<ShownHint>} change */
  const update = change => {
    if (shown) shown = Object.freeze({ ...shown, ...change });
  };

  return {
    /** 보이는 힌트(없으면 null). 얼린 객체 — 바꾸려면 아래 명령을 쓴다 */
    get shown() {
      return shown;
    },
    /** 지금 찾는 중인 힌트 종류(없으면 null) */
    get finding() {
      return finding;
    },
    /** 흐린 후보를 그린 칸인가 @param {number} cell */
    isGhosted: cell => ghosted.has(cell),
    /**
     * 새 요청을 연다: 번호를 새로 받고 찾는 중으로 표시한다. 앞 요청은 취소하지 않고 번호가 달라 결과만 버린다.
     * 돌려준 함수를 부르면 실제로 계산을 맡긴다(부르는 쪽은 그 사이에 "찾는 중" 표시를 그린다).
     * 결과 검사는 번호 일치를 먼저 보고, 그다음 fresh(판 동일성·숫자·메모 의도·일시정지·완료·편집 — 부르는 쪽 순서)를 본다.
     * 검사와 settle(결과 반영)은 같은 동기 구간에서 이어 부른다 — 사이에 Promise 경계가 없어 그 틈에 취소·새 요청·판 전환이
     * 끼어들 수 없다(돌려준 Promise를 기다린 뒤에 반영하면 안 된다). settle이 던진 예외는 번호가 그대로면 실패(failed)로 다시
     * settle한다(기존 hintForward의 try 범위: 계산·적용·적용 뒤 그리기). failed를 반영하다 던진 예외는 그대로 올라간다
     * @param {HintType} type
     * @param {number} [cell] "cell"(고른 칸 힌트)이 볼 칸: 요청을 연 순간의 칸이 그대로 간다
     * @returns {(g: Game, fresh: () => boolean, settle: (outcome: HintOutcome) => void) => Promise<void>}
     */
    begin: (type, cell) => {
      const mine = ++ticket;
      finding = type;
      return async (g, fresh, settle) => {
        abort = new AbortController();
        try {
          const hint = await request(type, g, abort.signal, cell);
          if (mine !== ticket) return;
          finding = null;
          settle(fresh() && hint ? { status: "found", hint } : { status: "none" });
        } catch (err) {
          // 취소(닫기·판 바꾸기)는 실패가 아니다 — 취소한 쪽이 이미 표시를 정리했다
          if (mine !== ticket || isAbort(err)) return;
          finding = null;
          settle({ status: "failed" });
        }
      };
    },
    /**
     * 진행 중인 요청을 무효로 만든다(계산 취소·번호 증가). 찾는 중이 아니면 아무것도 하지 않는다
     * @returns {boolean} 찾는 중이던 요청을 취소했는가(부르는 쪽이 "찾는 중" 글을 지운다)
     */
    cancel: () => {
      if (finding === null) return false;
      abort?.abort();
      abort = null;
      ticket += 1;
      finding = null;
      return true;
    },
    /**
     * 찾은 힌트를 보인다. view는 부르는 쪽이 고른 힌트 직전 맥락(이미 힌트를 보는 중이면 그 힌트의 view)
     * @param {Omit<ShownHint, "scene" | "showEvidence">} state
     */
    open: state => {
      const { view } = state;
      shown = Object.freeze({
        ...state,
        ...ownPlan(state),
        scenes: frozenList([...state.scenes]),
        view: Object.freeze({ ...view, selection: frozenList([...view.selection]) }),
        scene: 0,
        showEvidence: true,
      });
    },
    /**
     * 이 판 상태에서 힌트를 처음 보이는가: 처음이면 기억하고 true(힌트 횟수 +1), 같은 판 상태면 false
     * @param {string} revision noteRevision
     */
    tally: revision => {
      if (revision === counted) return false;
      counted = revision;
      return true;
    },
    /** 판이 바뀌면(만들기·편집·시작) 센 판 상태를 잊는다 */
    forget: () => {
      counted = "";
    },
    /** 장면으로(처음~마지막 사이로 맞춘다) @param {number} frame */
    goTo: frame => {
      if (shown) update({ scene: Math.max(0, Math.min(shown.frames.length - 1, frame)) });
    },
    /** 근거와 결과 / 결과만 @param {boolean} show */
    showEvidence: show => update({ showEvidence: show }),
    /**
     * 같은 힌트를 다시 계획했다(자세히/요약 전환): 장면·단계·공개 장면 수와 이어서 볼 장면
     * @param {import("./play-hint-frames.js").HintPlan} plan @param {number} scene
     */
    replan: (plan, scene) => update({ ...ownPlan(plan), scene }),
    /** 판에 그린 흐린 칸(복사해 쥔다) @param {Iterable<number>} cells */
    ghost: cells => {
      ghosted = new Set(cells);
    },
    /**
     * 보이는 힌트를 닫는다(요청 취소는 cancel). 흐린 칸도 비운다
     * @returns {PlayView | null} 닫은 힌트의 직전 맥락(선택을 되돌릴 때), 힌트가 없었으면 null
     */
    close: () => {
      const view = shown ? shown.view : null;
      shown = null;
      ghosted = new Set();
      return view;
    },
  };
};

/** @typedef {ReturnType<typeof createHintSession>} HintSession */

/**
 * 넣기·적용·지우기·고치기: 힌트를 판에 적용하고 안내 글을 돌려준다. 모든 적용은 되돌리기 한 번으로 통째로 되돌린다.
 * 안내의 개수는 실제로 바뀐 칸·후보만 센다(이미 지운 후보는 세지 않고, 메모하지 않았던 칸은 지금 후보를 먼저 적었다고 알린다).
 * 판이 힌트를 찾은 뒤 바뀌었는지(revision)·마지막 장면인지는 부르는 쪽이 먼저 본다
 * @param {Game} g @param {Hint} h @param {{ practice: boolean }} o practice: 해법 연습 판(틀린 숫자 대신 "입력한" 숫자, 근거 있는 제거는 두고 메모를 고친다)
 * @returns {string}
 */
export const applyHint = (g, h, { practice }) => {
  if (h.kind === "mistake") {
    const wrong = h.cells.filter(c => g.board[c] && !g.puzzle[c]);
    clearCells(g, wrong);
    return `${practice ? "입력한" : "틀린"} 숫자를 지웠어요: ${wrong.map(cellName).join(", ")}`;
  }
  if (h.kind === "notes" && h.cleared) {
    const blanks = g.board.flatMap((d, c) => (d || g.puzzle[c] ? [] : [c]));
    unsetNotes(g, blanks);
    return "빈칸의 메모를 해제했어요. 힌트를 다시 누르면 이어서 알려 줘요.";
  }
  if (h.kind === "notes") {
    // 연습은 목표 해법으로 지울 수 있는 후보를 되돌리지 않는다
    if (practice) repairPracticeNotes(g, h.cells);
    else resetNotes(g, h.cells);
    return `메모를 다시 채웠어요: ${h.cells.map(cellName).join(", ")}`;
  }
  // 고른 칸의 "아직" 안내에는 적용할 것이 없다(카드 버튼은 다음 숫자를 찾는다)
  if (h.kind === "wait") return "";
  // 다음 숫자: 확정과 앞 단계의 후보 제거 · 다음 한 수: 그 단계 · 답 보기: 확정만
  const step =
    h.kind === "next"
      ? h.scene.step
      : {
          placements: /** @type {Array<[number, number]>} */ ([[h.cell, h.digit]]),
          eliminations: h.kind === "step" ? h.scenes.flatMap(scene => scene.step.eliminations) : [],
        };
  // 실제로 지워지는 후보(칸 × 숫자, 겹치지 않게)와 먼저 메모로 적는 칸: applyHintStep과 같은 기준
  const logical = logicalCandidates(g);
  const removed = new Set(
    step.eliminations
      .filter(([c, d]) => !g.board[c] && (g.noteDefined[c] ? g.notes[c] : logical[c]) & (1 << (d - 1)))
      .map(([c, d]) => c * 10 + d)
  );
  const written = new Set([...removed].map(key => Math.floor(key / 10)).filter(c => !g.noteDefined[c])).size;
  applyHintStep(g, step);
  const placed = step.placements.map(([c, d]) => `${cellName(c)} = ${d}`).join(", ");
  const filled = written ? `(메모하지 않았던 ${written}칸은 지금 후보를 먼저 적었어요)` : "";
  return !placed
    ? removed.size
      ? `후보 ${removed.size}개를 지웠어요${filled}.`
      : "지울 후보가 이미 메모에 없어요."
    : `넣었어요: ${placed}` +
        (removed.size
          ? ` · ${h.kind === "step" ? "앞 단계 " : ""}후보 ${removed.size}개도 메모에서 지웠어요${filled}`
          : "");
};
