// 해법 퀴즈: 후보까지 적힌 판을 보고 지금 쓸 수 있는 해법을 네 개 중에서 고른다. 한 판에 10문제.
// 답하면 그 해법의 근거와 결과를 판에 그리고, 도감 요약과 결론을 보인다. 문제 만들기는 js/core/quiz.js,
// 풀던 한 라운드의 저장·점수는 js/core/quiz-session.js(설계 §7-5) — 닫았다 열어도 이어서 풀고, 답한 문제는 다시 채점하지 않는다.
import { button, confirmButton, menuRow, segmented, setSegmented } from "./components.js";
import { el } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { staticBoard } from "./static-board.js";
import { bindLocationPeek } from "./hint-peek.js";
import { renderExplanation } from "./hint-scene.js";
import { QUIZ_LENGTH, QUIZ_LEVELS, quizLevel, quizVerdict } from "../core/quiz.js";
import {
  advance,
  answerItem,
  dropQuestion,
  hasProgress,
  markUnavailable,
  missedTechniques,
  newSession,
  restoreQuestion,
  retryItem,
  scoreLine,
  scoreOf,
  setReady,
} from "../core/quiz-session.js";
import { isAbort, requestQuiz } from "../app/generate-client.js";
import { NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { explainStep } from "../core/hint-explanation.js";
import { techniqueName } from "../core/hint.js";

/** 고른 문제 범위(이번에 연 동안 기억한다) */
let level = /** @type {import("../core/quiz.js").QuizLevel} */ ("basic");

/** 한 문제를 만들 때 같은 해법의 다른 판으로 시도하는 최대 횟수(무한 재시도 금지) */
const ATTEMPTS = 5;

/** 첫 화면의 한 줄 @param {() => void} onOpen */
export const quizRow = onOpen =>
  menuRow({
    id: "open-quiz",
    title: "해법 퀴즈",
    desc: `판을 보고 쓸 수 있는 해법을 골라요 · 한 판 ${QUIZ_LENGTH}문제 · 풀던 판은 이어서`,
    onClick: onOpen,
  });

/** 라운드 ID: 화면 쪽에서만 난수를 쓴다(코어는 값을 받는다) */
const newRoundId = () => Math.floor(Math.random() * 36 ** 8).toString(36);

/**
 * @param {HTMLDialogElement} dialog
 * @param {{
 *   session: import("../core/quiz-session.js").QuizSession | null,
 *   save: (session: import("../core/quiz-session.js").QuizSession) => void,
 *   onPractice: (technique: string, roundId: string) => void,
 *   onTechnique: (technique: string, roundId: string) => void,
 * }} o
 *   session: 저장해 둔 풀던 라운드(없으면 새로) · save: 상태가 바뀔 때마다 저장 · onPractice: 그 해법 연습을 연다(라운드를 기억한 채) ·
 *   onTechnique: 해법 상세(읽기 전용)를 이 창 위에 연다
 */
export const openQuiz = (dialog, { session: saved, save, onPractice, onTechnique }) => {
  let s = saved;
  if (s) level = s.level;

  const progress = el("p", { class: "quiz-progress num", role: "status" });
  const stage = el("div", { class: "quiz-stage" });
  const status = el("p", { class: "notice-slot", role: "status" });

  /** 진행 중인 라운드를 지금 문제로 */
  const current = () => /** @type {import("../core/quiz-session.js").QuizSession} */ (s);
  /** @param {import("../core/quiz-session.js").QuizSession} next */
  const commit = next => {
    s = next;
    save(next);
  };

  /** 지금 보이는(답한 뒤 해설을 보는) 문제의 해법. 없으면 null */
  let shown = /** @type {string | null} */ (null);
  const practice = button({
    id: "quiz-practice",
    label: "연습하기",
    title: "이 문제의 해법을 연습해요",
    icon: "play",
    disabled: true,
    onClick: () => {
      if (!shown || !s) return;
      dialog.close();
      onPractice(shown, s.roundId);
    },
  });
  const next = button({
    id: "quiz-next",
    label: "다음 문제",
    variant: "primary",
    icon: "chevron-right",
    disabled: true,
    onClick: () => {
      if (!s || s.finished) return;
      const item = s.items[s.index];
      // 답하지 않은 문제를 자동으로 넘기거나 채점하지 않는다: 답했거나 만들 수 없는 문제만 넘어간다
      if (item.status !== "answered" && item.status !== "unavailable") return;
      commit(advance(s));
      render();
    },
  });

  const levels = segmented({
    id: "quiz-level",
    label: "문제 범위",
    options: QUIZ_LEVELS.map(l => /** @type {const} */ ([l.value, l.label])),
    value: level,
    onChange: value => {
      const to = quizLevel(value);
      setSegmented(levels, level);
      // 풀던 판이 있으면 버리기 전에 확인한다(진행이 없으면 바로 바꾼다)
      if (s && !s.finished && hasProgress(s)) {
        if (to !== level) askSwitch(to);
        return;
      }
      begin(to);
    },
  });

  /** 열 때마다 바뀐다: 닫거나 새 라운드를 시작하면 만들던 문제의 결과를 버린다 */
  let token = 0;
  /** 이 창의 문제 만들기 취소(설계 §4-6): 창을 닫거나 새 라운드를 시작하면 Worker 계산도 멈춘다. 취소는 실패도 오답도 아니다 */
  let making = new AbortController();
  /** @type {Map<number, Promise<void>>} 문제 번호 → 만드는 중인 요청 */
  let fetching = new Map();
  /** @type {Map<number, number>} 문제 번호 → 사용자가 다시 시도한 횟수(시드를 바꾼다) */
  const retries = new Map();

  /**
   * 문제 i를 만들어 세션에 적는다(Worker). 만들 수 없는 판이면 같은 해법의 다른 판으로 최대 ATTEMPTS번.
   * 모두 안 되면 unavailable. 취소(창 닫기·새 라운드)는 아무것도 적지 않는다
   * @param {number} i
   */
  const fetchQuestion = i => {
    const known = fetching.get(i);
    if (known) return known;
    const mine = token;
    const round = current();
    const pick = round.picks[i];
    const shift = (retries.get(i) ?? 0) * ATTEMPTS;
    const signal = making.signal;
    const promise = (async () => {
      for (let k = shift; k < shift + ATTEMPTS; k++) {
        if (mine !== token) return;
        /** @type {Awaited<ReturnType<typeof requestQuiz>> | undefined} */
        let q;
        try {
          q = await requestQuiz(
            { technique: pick.technique, seed: pick.seed + k * 7919 },
            round.seed + i * 101 + k,
            round.level,
            signal
          );
        } catch (err) {
          if (isAbort(err) || mine !== token) return;
          q = null;
        }
        if (mine !== token) return;
        if (q) {
          commit(setReady(current(), i, q));
          return;
        }
      }
      if (mine === token) commit(markUnavailable(current(), i));
    })().finally(() => {
      if (fetching.get(i) === promise) fetching.delete(i);
    });
    fetching.set(i, promise);
    return promise;
  };

  /** 새 라운드를 시작한다(이전 라운드와 만들던 문제는 버린다) @param {import("../core/quiz.js").QuizLevel} to */
  const begin = to => {
    level = to;
    token += 1;
    making.abort();
    making = new AbortController();
    fetching = new Map();
    retries.clear();
    commit(newSession(newRoundId(), to, 1 + Math.floor(Math.random() * 0x7fffffff)));
    setSegmented(levels, level);
    render();
  };

  /** 풀던 판이 있는데 다른 범위를 골랐다: 새 라운드로 바꿀지 묻는다 @param {import("../core/quiz.js").QuizLevel} to */
  const askSwitch = to => {
    const round = current();
    const { answered, correct, unavailable } = scoreOf(round);
    const label = QUIZ_LEVELS.find(l => l.value === to)?.label ?? "";
    practice.disabled = true;
    next.disabled = true;
    stage.replaceChildren(
      el(
        "section",
        { class: "quiz-switch" },
        el("p", {
          class: "quiz-question",
          text: `‘${label}’ 범위로 새 라운드를 시작할까요?`,
        }),
        el("p", {
          class: "field-help",
          text: `지금까지 푼 ${answered}문제(맞힘 ${correct})${unavailable ? ` · 만들지 못한 ${unavailable}문제` : ""}의 점수와 만들어 둔 문제는 사라져요. 계속 풀면 그대로 이어서 해요.`,
        }),
        el(
          "div",
          { class: "actions-row" },
          confirmButton({
            id: "quiz-switch-confirm",
            label: "새 라운드 시작",
            confirmLabel: "정말 시작",
            variant: "primary",
            onConfirm: () => begin(to),
          }),
          button({ id: "quiz-switch-cancel", label: "계속 풀기", onClick: () => render() })
        )
      )
    );
    status.textContent = "";
    /** @type {HTMLElement} */ (stage.querySelector("#quiz-switch-cancel")).focus({ preventScroll: true });
  };

  /** 진행 줄: "4/10 · 맞힘 3" (맞힘은 답한 문제 중) */
  const paintProgress = () => {
    const round = current();
    const { correct } = scoreOf(round);
    progress.textContent = `${Math.min(round.index + 1, round.items.length)}/${round.items.length} · 맞힘 ${correct}`;
  };

  const askLine = () =>
    el("p", { class: "quiz-question", text: "후보까지 적힌 이 판에서 지금 쓸 수 있는 해법은 무엇일까요?" });

  /**
   * 판 옆(좁으면 아래)의 답안 칸: 질문 → 보기 → 해설. 답하면 판정이 질문 자리를 대신한다(보기도 판도 움직이지 않는다)
   * @param {HTMLElement} question @param {HTMLElement} verdict @param {...HTMLElement} parts
   */
  const answerArea = (question, verdict, ...parts) =>
    el("div", { class: "quiz-answer" }, el("div", { class: "quiz-ask" }, question, verdict), ...parts);

  /** 문제 화면의 뼈대: 판 자리를 지키는 스켈레톤(만드는 동안 창 크기 유지) */
  const skeleton = () =>
    stage.replaceChildren(
      el("div", { class: "quiz-loading", "aria-busy": "true", text: "문제를 만드는 중…" }),
      // 답안·해설 자리도 문제 화면과 같은 부품으로 채운다 → 문제가 와도 자리가 그대로다
      answerArea(
        askLine(),
        el("p", { class: "quiz-verdict", "aria-hidden": "true" }),
        el(
          "div",
          { class: "quiz-options", "aria-hidden": "true" },
          ...Array.from({ length: 4 }, () => button({ label: "", class: "quiz-option-skeleton", disabled: true }))
        ),
        el(
          "div",
          { class: "quiz-feedback", "aria-hidden": "true" },
          el("p", { class: "field-help quiz-summary" }),
          el("div", { class: "hint-text quiz-explain" }),
          button({ label: "해법 자세히 보기", size: "s", class: "is-invisible", disabled: true })
        )
      )
    );

  /** 지금 문제 번호의 상태에 맞는 화면을 그린다 */
  const render = async () => {
    const round = current();
    if (round.finished) return showResult();
    const mine = token;
    const i = round.index;
    paintProgress();
    shown = null;
    practice.disabled = true;
    next.disabled = true;
    const item = round.items[i];
    status.textContent = "";
    if (item.status === "unavailable") return paintUnavailable(i);
    if (item.status === "pending" || (item.status !== "answered" && !item.question)) {
      skeleton();
      await fetchQuestion(i);
      if (mine !== token || current().index !== i) return;
      // 만들기를 마쳤다(성공이면 ready, 실패면 unavailable). 취소되었으면 아무것도 바뀌지 않아 다시 그리지 않는다
      if (current().items[i].status !== "pending") render();
      return;
    }
    // 다음 문제는 지금 문제를 푸는 동안 미리 만든다
    if (i + 1 < round.items.length && round.items[i + 1].status === "pending") void fetchQuestion(i + 1);
    paintQuestion(i);
  };

  /** 만들지 못한 문제: 건너뛰거나(오답이 아니다) 명시적으로 다시 만든다 @param {number} i */
  const paintUnavailable = i => {
    const retry = button({
      id: "quiz-retry",
      label: "다시 만들기",
      icon: "restart",
      onClick: () => {
        retries.set(i, (retries.get(i) ?? 0) + 1);
        commit(retryItem(current(), i));
        render();
      },
    });
    stage.replaceChildren(
      el(
        "section",
        { class: "quiz-unavailable" },
        el("p", { class: "quiz-question", text: "이 문제를 만들지 못했어요." }),
        el("p", {
          class: "field-help",
          text: "오답으로 세지 않아요. 다음 문제로 넘어가거나 다시 만들어 볼 수 있어요.",
        }),
        el("div", { class: "actions-row" }, retry)
      )
    );
    /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent =
      i + 1 < current().items.length ? "다음 문제" : "결과 보기";
    next.disabled = false;
    status.textContent = "문제를 만들지 못해 건너뛸 수 있어요.";
  };

  /** 만들어 둔(또는 이미 답한) 문제를 그린다. 답한 문제는 고른 보기와 해설을 그대로 복원한다 — 다시 채점하지 않는다 @param {number} i */
  const paintQuestion = i => {
    const item = current().items[i];
    const stored = item.question;
    const q = stored ? restoreQuestion(stored) : null;
    if (!stored || !q) {
      if (item.status === "answered" && stored) {
        // 해법 판정이 바뀌어 한 수를 다시 찾지 못해도 저장해 둔 정오답은 그대로 보인다
        stage.replaceChildren(
          el("p", {
            class: "quiz-verdict",
            role: "status",
            text: verdictText(item.verdict === "right", stored.technique),
          }),
          el("p", { class: "field-help", text: SUMMARY[stored.technique] ?? "" })
        );
        shown = stored.technique;
        practice.disabled = false;
        finishAnswerUi(i);
        return;
      }
      // 저장해 둔 풀지 않은 문제를 다시 그릴 수 없으면 다시 만든다
      commit(dropQuestion(current(), i));
      return render();
    }
    const view = staticBoard(q.board, q.cands, { label: "퀴즈 스도쿠 판" });
    const text = el("div", { class: "hint-text quiz-explain" });
    const question = askLine();
    const verdict = el("p", { class: "quiz-verdict", role: "status" });
    const summary = el("p", { class: "field-help quiz-summary" });
    const named = el("p", { class: "field-help quiz-name-note" });
    const detail = button({
      id: "quiz-detail",
      label: "해법 자세히 보기",
      size: "s",
      disabled: true,
      onClick: () => onTechnique(q.technique, current().roundId),
    });
    const peek = bindLocationPeek(view.board, text, view.lines);
    const options = q.options.map(id =>
      button({
        label: techniqueName(id),
        class: "quiz-option",
        "data-technique": id,
        onClick: () => answer(id),
      })
    );
    /** 답한 모양으로 그린다: 보기 표시와 해설 @param {string} id */
    const reveal = id => {
      const right = id === q.technique;
      question.classList.add("is-invisible");
      for (const b of options) {
        b.disabled = true;
        const t = b.dataset.technique;
        b.classList.toggle("is-correct", t === q.technique);
        b.classList.toggle("is-wrong", t === id && !right);
      }
      const frames = explainStep(q.scene, q.board);
      const last = frames[frames.length - 1];
      peek.reset();
      view.draw(last.visual, q.cands);
      verdict.textContent = verdictText(right, q.technique);
      summary.textContent = SUMMARY[q.technique] ?? "";
      named.textContent = NAME_NOTE[q.technique] ? `이름 · ${NAME_NOTE[q.technique]}` : "";
      renderExplanation(text, last.text, last.visual);
      detail.disabled = false;
      shown = q.technique;
      practice.disabled = false;
      finishAnswerUi(i);
    };
    /** @param {string} id */
    const answer = id => {
      const round = current();
      if (round.items[i].status !== "ready") return;
      // 답을 먼저 저장한다 — 해설을 보다 새로고침해도 정답 집계는 한 번이다
      commit(answerItem(round, i, id));
      paintProgress();
      reveal(id);
      next.focus({ preventScroll: true });
      verdict.scrollIntoView({ block: "nearest" });
    };
    /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent = "다음 문제";
    stage.replaceChildren(
      view.wrap,
      answerArea(
        question,
        verdict,
        el("div", { class: "quiz-options", role: "group", "aria-label": "보기" }, ...options),
        el("div", { class: "quiz-feedback" }, summary, named, text, detail)
      )
    );
    if (item.status === "answered" && item.chosen) {
      reveal(item.chosen);
      status.textContent = "";
      view.firstCell.focus({ preventScroll: true });
      return;
    }
    status.textContent = "";
    view.firstCell.focus({ preventScroll: true });
  };

  /** @param {boolean} right @param {string} technique */
  const verdictText = (right, technique) =>
    right ? `맞았어요! ${techniqueName(technique)}예요.` : `아쉬워요. 정답은 ${techniqueName(technique)}예요.`;

  /** 답한 뒤 아래쪽 버튼(다음 문제·결과 보기) @param {number} i */
  const finishAnswerUi = i => {
    /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent =
      i + 1 < current().items.length ? "다음 문제" : "결과 보기";
    next.disabled = false;
  };

  const showResult = () => {
    const round = current();
    shown = null;
    practice.disabled = true;
    next.disabled = true;
    const score = scoreOf(round);
    progress.textContent = `${round.items.length}/${round.items.length} · 맞힘 ${score.correct}`;
    const again = button({
      id: "quiz-again",
      label: "한 판 더",
      icon: "restart",
      variant: "primary",
      onClick: () => begin(round.level),
    });
    const missed = missedTechniques(round);
    const line = scoreLine(score);
    stage.replaceChildren(
      el(
        "section",
        { class: "quiz-result" },
        el("p", { class: "quiz-score num", text: score.answered ? `${score.correct}/${score.answered}` : "–" }),
        el("p", { class: "field-help quiz-score-line", text: line }),
        ...(score.answered ? [el("p", { class: "field-help", text: quizVerdict(score.correct, score.answered) })] : []),
        ...(missed.length
          ? [
              el("h3", { class: "records-subtitle", text: "틀린 해법 다시 보기" }),
              el(
                "div",
                { class: "menu-list" },
                ...missed.map(id =>
                  menuRow({
                    title: techniqueName(id),
                    desc: SUMMARY[id] ?? "",
                    note: "누르면 설명과 예제, 연습은 그 안에서",
                    "data-technique": id,
                    onClick: () => onTechnique(id, round.roundId),
                  })
                )
              ),
            ]
          : []),
        el("div", { class: "quiz-again" }, again)
      )
    );
    status.textContent = score.answered ? `${line}. ${quizVerdict(score.correct, score.answered)}` : line;
    again.focus({ preventScroll: true });
  };

  const body = el(
    "div",
    {},
    el("section", { class: "field-section quiz" }, el("div", { class: "quiz-head" }, levels, progress), stage)
  );
  fillDialog(dialog, {
    title: "해법 퀴즈",
    body,
    notice: status,
    actions: [practice, next],
    closeId: "quiz-close",
    footClose: false,
  });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener(
    "close",
    () => {
      // 창을 닫으면 만들던 문제 계산을 멈춘다. 만들던 문제는 오답도 만들지 못한 문제도 아니다 — 라운드는 그대로 저장되어 있다
      token += 1;
      making.abort();
      dialog.replaceChildren();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
    { once: true }
  );
  dialog.showModal();
  if (s) {
    setSegmented(levels, level);
    render();
  } else begin(level);
};
