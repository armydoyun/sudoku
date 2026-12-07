// 해법 퀴즈: 후보까지 적힌 판을 보고 지금 쓸 수 있는 해법을 네 개 중에서 고른다. 한 판에 10문제.
// 답하면 그 해법의 근거와 결과를 판에 그리고, 도감 요약과 결론을 보인다. 문제 만들기는 js/core/quiz.js.
import { button, menuRow, segmented, setSegmented } from "./components.js";
import { el, fillDialog } from "./dom.js";
import { staticBoard } from "./static-board.js";
import { bindLocationPeek } from "./hint-peek.js";
import { renderExplanation } from "./hint-scene.js";
import { QUIZ_LENGTH, QUIZ_LEVELS, quizLevel, quizRound, quizVerdict } from "../core/quiz.js";
import { requestQuiz } from "../app/generate-client.js";
import { NAME_NOTE, SUMMARY } from "../core/glossary.js";
import { explainStep } from "../core/hint-explanation.js";
import { techniqueName } from "../core/hint.js";

/** 고른 문제 범위(이번에 연 동안 기억한다) */
let level = /** @type {import("../core/quiz.js").QuizLevel} */ ("basic");

/** 첫 화면의 한 줄 @param {() => void} onOpen */
export const quizRow = onOpen =>
  menuRow({
    id: "open-quiz",
    title: "해법 퀴즈",
    desc: `판을 보고 쓸 수 있는 해법을 골라요 · 한 판 ${QUIZ_LENGTH}문제`,
    onClick: onOpen,
  });

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ onPractice: (technique: string) => void }} o onPractice: 그 해법 연습을 연다
 */
export const openQuiz = (dialog, { onPractice }) => {
  /** 이번 판: 문제 목록, 지금 문제 번호, 맞힌 수, 틀린 해법 */
  let round = /** @type {ReturnType<typeof quizRound>} */ ([]);
  let index = 0;
  let correct = 0;
  /** @type {string[]} */
  let missed = [];
  let seed = 0;
  /** @type {import("../core/quiz.js").QuizQuestion | null} */
  let question = null;
  let answered = false;

  const progress = el("p", { class: "quiz-progress num", role: "status" });
  const stage = el("div", { class: "quiz-stage" });
  const status = el("p", { class: "notice-slot", role: "status" });

  const practice = button({
    id: "quiz-practice",
    label: "이 해법 연습하기",
    icon: "play",
    disabled: true,
    onClick: () => {
      if (!question) return;
      dialog.close();
      onPractice(question.technique);
    },
  });
  const next = button({
    id: "quiz-next",
    label: "다음 문제",
    variant: "primary",
    icon: "chevron-right",
    disabled: true,
    onClick: () => {
      if (!answered) return;
      index += 1;
      if (index < round.length) ask();
      else showResult();
    },
  });

  const levels = segmented({
    id: "quiz-level",
    label: "문제 범위",
    options: QUIZ_LEVELS.map(l => /** @type {const} */ ([l.value, l.label])),
    value: level,
    onChange: value => {
      level = quizLevel(value);
      setSegmented(levels, level);
      start();
    },
  });

  /** 판을 새로 시작할 때마다 바뀐다(범위를 바꾸면 만들던 문제는 버린다) */
  let roundToken = 0;
  /** 이번 판의 문제 만들기 취소(설계 §4-6): 범위를 바꾸거나 창을 닫으면 Worker 계산도 멈춘다. 취소는 실패로 세지 않는다 */
  let making = new AbortController();
  /** @type {Map<number, Promise<import("../core/quiz.js").QuizQuestion | null>>} 문제 번호 → 만드는 중인 문제 */
  let made = new Map();
  /** 문제 i를 만든다(Worker). 만들 수 없는 판이면 같은 해법의 다른 판으로 몇 번 더 @param {number} i */
  const fetchQuestion = i => {
    const known = made.get(i);
    if (known) return known;
    const token = roundToken;
    const roundSeed = seed;
    const roundLevel = level;
    const pick = round[i];
    const signal = making.signal;
    const promise = (async () => {
      for (let k = 0; k < 5; k++) {
        if (token !== roundToken) return null;
        const q = await requestQuiz(
          { technique: pick.technique, seed: pick.seed + k * 7919 },
          roundSeed + i * 101 + k,
          roundLevel,
          signal
        );
        if (token !== roundToken) return null;
        if (q) return q;
      }
      return null;
    })();
    made.set(i, promise);
    return promise;
  };

  const start = () => {
    seed = 1 + Math.floor(Math.random() * 0x7fffffff);
    round = quizRound(seed, level);
    roundToken += 1;
    making.abort();
    making = new AbortController();
    made = new Map();
    index = 0;
    correct = 0;
    missed = [];
    ask();
  };

  const ask = async () => {
    const token = roundToken;
    const at = index;
    question = null;
    answered = false;
    practice.disabled = true;
    next.disabled = true;
    progress.textContent = `${index + 1}/${round.length} · 맞힘 ${correct}`;
    // 판을 만드는 동안: 실제 문제 화면과 같은 스켈레톤 구조로 창 크기를 유지한다
    stage.replaceChildren(
      el("div", { class: "quiz-loading", "aria-busy": "true", text: "문제를 만드는 중…" }),
      el("p", { class: "quiz-question", text: "후보까지 적힌 이 판에서 지금 쓸 수 있는 해법은 무엇일까요?" }),
      el("p", { class: "quiz-verdict", "aria-hidden": "true" }),
      el(
        "div",
        { class: "quiz-options", "aria-hidden": "true" },
        ...Array.from({ length: 4 }, () => button({ label: "", class: "quiz-option-skeleton", disabled: true }))
      ),
      el("div", { class: "quiz-feedback", "aria-hidden": "true" })
    );
    const ready = await fetchQuestion(at).catch(() => null);
    if (token !== roundToken || at !== index) return;
    question = ready;
    // 다음 문제는 지금 문제를 푸는 동안 미리 만든다
    if (at + 1 < round.length) fetchQuestion(at + 1).catch(() => null);
    if (!question) {
      stage.replaceChildren(el("p", { class: "field-help", text: "이 문제를 만들지 못했어요. 다음 문제로 넘어가요." }));
      answered = true;
      next.disabled = false;
      return;
    }
    const q = question;
    const view = staticBoard(q.board, q.cands, { label: "퀴즈 스도쿠 판" });
    const text = el("div", { class: "hint-text quiz-explain" });
    const verdict = el("p", { class: "quiz-verdict", role: "status" });
    const summary = el("p", { class: "field-help quiz-summary" });
    const named = el("p", { class: "field-help quiz-name-note" });
    const peek = bindLocationPeek(view.board, text, view.lines);
    const options = q.options.map(id =>
      button({
        label: techniqueName(id),
        class: "quiz-option",
        "data-technique": id,
        onClick: () => answer(id),
      })
    );
    /** @param {string} id */
    const answer = id => {
      if (answered) return;
      answered = true;
      const right = id === q.technique;
      if (right) correct += 1;
      else missed.push(q.technique);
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
      verdict.textContent = right
        ? `맞았어요! ${techniqueName(q.technique)}예요.`
        : `아쉬워요. 정답은 ${techniqueName(q.technique)}예요.`;
      summary.textContent = SUMMARY[q.technique] ?? "";
      named.textContent = NAME_NOTE[q.technique] ? `이름 · ${NAME_NOTE[q.technique]}` : "";
      renderExplanation(text, last.text, last.visual);
      progress.textContent = `${index + 1}/${round.length} · 맞힘 ${correct}`;
      practice.disabled = false;
      next.disabled = false;
      /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent =
        index + 1 < round.length ? "다음 문제" : "결과 보기";
      next.focus({ preventScroll: true });
      verdict.scrollIntoView({ block: "nearest" });
    };
    /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent = "다음 문제";
    stage.replaceChildren(
      view.wrap,
      el("p", { class: "quiz-question", text: "후보까지 적힌 이 판에서 지금 쓸 수 있는 해법은 무엇일까요?" }),
      verdict,
      el("div", { class: "quiz-options", role: "group", "aria-label": "보기" }, ...options),
      el("div", { class: "quiz-feedback" }, summary, named, text)
    );
    status.textContent = "";
    view.firstCell.focus({ preventScroll: true });
  };

  const showResult = () => {
    question = null;
    practice.disabled = true;
    next.disabled = true;
    progress.textContent = `${round.length}/${round.length} · 맞힘 ${correct}`;
    const again = button({ id: "quiz-again", label: "한 판 더", icon: "restart", variant: "primary", onClick: start });
    const unique = [...new Set(missed)];
    stage.replaceChildren(
      el(
        "section",
        { class: "quiz-result" },
        el("p", { class: "quiz-score num", text: `${correct}/${round.length}` }),
        el("p", { class: "field-help", text: quizVerdict(correct, round.length) }),
        ...(unique.length
          ? [
              el("h3", { class: "records-subtitle", text: "틀린 해법 연습하기" }),
              el(
                "div",
                { class: "menu-list" },
                ...unique.map(id =>
                  menuRow({
                    title: techniqueName(id),
                    desc: SUMMARY[id] ?? "",
                    "data-technique": id,
                    onClick: () => {
                      dialog.close();
                      onPractice(id);
                    },
                  })
                )
              ),
            ]
          : []),
        el("div", { class: "quiz-again" }, again)
      )
    );
    status.textContent = quizVerdict(correct, round.length);
    again.focus({ preventScroll: true });
  };

  const body = el(
    "div",
    {},
    el("section", { class: "field-section quiz" }, el("div", { class: "quiz-head" }, levels, progress), stage)
  );
  fillDialog(dialog, { title: "해법 퀴즈", body, notice: status, actions: [practice, next], closeId: "quiz-close" });
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener(
    "close",
    () => {
      roundToken += 1;
      making.abort();
      if (opener?.isConnected) opener.focus({ preventScroll: true });
    },
    { once: true }
  );
  dialog.showModal();
  start();
};
