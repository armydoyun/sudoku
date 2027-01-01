// 결과 패널(AICO-04A): 완성·실패 패널의 글, "더 보기" 창(보조 행동·새 업적·퍼즐 분석), 새 판 요청의 잠금.
// 패널은 판을 덮지 않고 입력 영역 자리(.stage-side)에 온다 — 자리 바꿈은 css/play.css가 #result-card[hidden]만 보고 한다.
// 완료·실패의 Game 변경, onWin/onFail 호출, saveGame·render·포커스의 순서는 mountGame(game.js)의 finish·fail이 쥔다.
// 여기는 그 사이에 끼는 "패널에 무엇을 쓰나"와 "새 판을 요청하는 동안 버튼을 잠그나"만 맡는다 — Game·시계·저장은 모른다.
import { button, dropdown } from "./components.js";
import { achievementRow } from "./dialogs.js";
import { fillDialog } from "./dialog-layout.js";
import { RESULT_EXTRAS, nextLabelOf } from "../core/ledger.js";
import { byId as $, el } from "./dom.js";
import { secondsFaster } from "../core/records.js";
import { monthBadgeLabel } from "../core/daily.js";
import { formatTime } from "../core/time.js";
import { trendChart } from "./result-trend.js";
import { DIFFICULTY_ORDER, levelName } from "./puzzle-names.js";
import { TIER_NAMES } from "../core/logic/index.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";

/** @typedef {import("../core/game.js").Game} Game */

/**
 * 완료 기록(onWin)이 돌려주는 값: 이 판의 기록·연속·일일·업적과 이미 센 판인지(duplicate),
 * 그리고 성장 피드백 — 최근 흐름(recent, 3판 미만이면 빈 배열)과 다음 업적(next). 기록에 넣지 않은 판은 비어 있다
 * @typedef {Omit<ReturnType<typeof import("../core/records.js").recordWin>, "records"> & {
 *   daily: null | { key: string, first: boolean, isBest: boolean, previous: number | null, streak: number, month: string | null },
 *   achievements: string[],
 *   themes?: string[],
 *   recent: ReturnType<typeof import("../core/ledger.js").recentTimes>,
 *   next: ReturnType<typeof import("../core/achievements.js").nextAchievement>,
 *   duplicate?: boolean,
 * }} WinResult
 */

/** @typedef {"quiz" | "glossary" | "course" | "tutorial"} LearningScreen */

/** 돌아갈 학습 화면과 그 버튼 이름 @type {Readonly<Record<LearningScreen, string>>} */
const BACK_LABEL = Object.freeze({
  quiz: "퀴즈로 돌아가기",
  glossary: "해법 상세로",
  course: "코스 목록으로",
  tutorial: "배우기 목록으로",
});

/**
 * 이 판을 연 학습 화면. 코스의 자유 연습은 주 버튼이 이미 "코스 목록으로"라 따로 두지 않는다. 출처 없는 연습은 null
 * @param {import("../core/ledger.js").CompletionSource} source
 * @returns {LearningScreen | null}
 */
const learningScreen = ({ kind, origin, free }) => {
  if (kind === "course") return free ? null : "course";
  if (kind === "tutorial") return "tutorial";
  return origin?.kind === "quiz" || origin?.kind === "glossary" ? origin.kind : null;
};

/**
 * 풀이기가 쓴 해법을 어려운 것부터(등급 → 점수, 둘 다 같으면 먼저 쓴 것부터). 모르는 해법 ID는 뺀다
 * @param {Record<string, number> | null | undefined} counts
 */
const hardestFirst = counts =>
  Object.entries(counts ?? {})
    .map(([id, n]) => ({ id, t: ALL_TECHNIQUE_BY_ID[id], n }))
    .filter(({ t }) => t)
    .sort((a, b) => b.t.tier - a.t.tier || b.t.score - a.t.score);

/**
 * 결과 패널의 평균 비교 한 조각. 이 판 전의 평균이 없으면 빈 글
 * @param {number} ms @param {number | null} averageBefore
 */
export const averageLine = (ms, averageBefore) => {
  if (averageBefore === null) return "";
  const faster = secondsFaster(ms, averageBefore);
  if (!faster) return "평균과 같음";
  return `평균보다 ${formatTime(Math.abs(faster) * 1000)} ${faster > 0 ? "빠름" : "느림"}`;
};

/**
 * 결과 패널의 도전 비교 한 조각(평균 비교 자리에 대신 온다). 화면에 보이는 초끼리 견준다
 * @param {number} ms @param {import("../app/links.js").Challenge} challenge
 */
export const challengeLine = (ms, { t }) => {
  const faster = secondsFaster(ms, t * 1000);
  if (!faster) return "도전 기록과 같음";
  const gap = formatTime(Math.abs(faster) * 1000);
  return faster > 0 ? `도전 성공 · ${gap} 빠름` : `도전 기록까지 ${gap}`;
};

/**
 * 기록 안내를 " · "로 이어 쓰고, 평균 비교는 그 줄 끝에 붙인다(줄을 더하지 않는다). 안내가 없으면 비교만 남는다.
 * 조각마다 span이라 좁은 화면에서도 "02:59 / 단축"처럼 조각 안에서 끊기지 않고, 구분점은 앞 조각에 붙어 줄 머리에 오지 않는다
 * @param {HTMLElement} node @param {string[]} note @param {string} compare 빠름·느림 모두 보통 글자색
 */
const writeNote = (node, note, compare) => {
  const parts = compare ? [...note, compare] : note;
  // 비교만 남으면 시간의 설명이다: 시간 바로 아래에 붙인다(css/play.css)
  node.classList.toggle("is-compare-only", !!compare && !note.length);
  node.replaceChildren(
    ...parts.flatMap((text, k) => {
      const last = k === parts.length - 1;
      const part = el("span", {
        class: compare && last ? "result-compare" : "result-part",
        text: last ? text : `${text} ·`,
      });
      return last ? [part] : [part, " "];
    })
  );
};

/**
 * 결과 카드의 난이도 한 줄: 가장 어려운 해법 · 그 등급의 해법 횟수 · 난이도 점수.
 * rating.hardest는 가장 높은 등급에서 "처음" 쓴 해법이라, 같은 등급에 점수가 더 높은 해법이 있으면 아래 풀이 요약의 첫 해법과 어긋난다.
 * 그래서 쓴 횟수(counts)에서 고른다 — 이미 저장된 판도 바르게 보인다. counts가 없는 예전 판만 rating.hardest를 쓴다.
 * 마스터의 hardest는 확장 해법 중 가장 어려운 것이고(생성용 해법이 더 어려울 수 있다), 횟수는 확장 해법을 쓴 횟수다 → "확장 해법"이라고 밝힌다
 * @param {Pick<Game, "rating" | "difficulty">} game
 */
export const ratingLine = ({ rating, difficulty }) => {
  if (!rating?.hardest) return "";
  const master = difficulty === "master";
  const hardest = (master ? null : hardestFirst(rating.counts)[0]?.t) ?? ALL_TECHNIQUE_BY_ID[rating.hardest];
  if (!hardest) return "";
  const tier = TIER_NAMES[hardest.tier];
  return [
    `가장 어려운 ${master ? "확장 " : ""}해법: ${hardest.name}(${tier})`,
    // 같은 등급 안의 체감 차이: 그 등급의 해법이 몇 번 필요했나(기초 등급은 늘 많아서 뺀다)
    ...(hardest.tier >= 2 && rating.hardCount ? [`${master ? "확장" : tier} 해법 ${rating.hardCount}번 필요`] : []),
    `난이도 점수 ${rating.score}`,
  ].join(" · ");
};

/**
 * 결과 카드의 풀이 요약(설계 §7-6): 이 판에 쓴 중급 이상 해법과 횟수(어려운 것부터 다섯 가지까지). 기초 해법만 썼으면 그렇게 말한다.
 * 집계 주체는 풀이기다(사용자가 쓴 해법이 아니다). 해법 이름은 공용 해법 상세로 이어지는 버튼이고, 열어 봐도 완료 기록은 그대로다.
 * 카운트가 없는 예전 판이나 모르는 해법 ID는 요약 없이 비운다
 * @param {HTMLElement} container
 * @param {Record<string, number> | null | undefined} counts
 * @param {(id: string) => void} onOpen
 */
export const renderTechniques = (container, counts, onOpen) => {
  container.replaceChildren();
  if (!counts) return;
  const used = hardestFirst(counts);
  if (!used.length) return;
  const hard = used.filter(({ t }) => t.tier >= 2);
  if (!hard.length) {
    container.append("풀이기가 사용한 해법: 기초 해법만");
    return;
  }
  container.append(el("span", { class: "result-lead", text: "풀이기가 사용한 해법: " }));
  hard.slice(0, 5).forEach(({ id, t, n }, k) => {
    // 버튼 사이는 간격으로 나누고, 이어 읽을 때만 구분 글자를 둔다
    if (k) container.append(el("span", { class: "sr-only", text: " · " }));
    container.append(
      button({
        label: `${t.name} ${n}번`,
        size: "s",
        class: "result-technique",
        "data-technique": id,
        "aria-description": "해법 설명과 예제를 열어요",
        onClick: () => onOpen(id),
      })
    );
  });
  if (hard.length > 5) container.append(` 외 ${hard.length - 5}가지`);
};

/**
 * 새 업적 한 줄. 셋부터는 개수와 첫 이름, 나머지 개수만 적고(좁은 화면에서도 한 줄), 전체 이름은 "더 보기" 창에 있다.
 * 월 배지를 새로 얻었으면 같은 줄 앞에 잇는다(줄을 더하지 않는다). 그때는 업적이 둘부터 개수만 적는다
 * 새 바탕(보상 테마)이 열렸으면 "새 바탕: 한지"를 앞세우고, 그때는 업적을 개수만 적어 한 줄에 담는다
 * @param {string[]} names @param {string} [badge] 이번에 얻은 월 배지("12월 완주") @param {string[]} [themes] 이번에 열린 바탕
 */
export const achievementLine = (names, badge = "", themes = []) => {
  if (themes.length) {
    const unlocked = `새 바탕: ${themes.join(" · ")}`;
    return [badge, unlocked, names.length ? `업적 ${names.length}개` : ""].filter(Boolean).join(" · ");
  }
  if (badge) {
    if (!names.length) return `새 배지: ${badge}`;
    return `${badge} · ${names.length > 1 ? `새 업적 ${names.length}개` : `새 업적: ${names[0]}`}`;
  }
  if (names.length > 2) return `새 업적 ${names.length}개 · ${names[0]} 외 ${names.length - 1}개`;
  return names.length ? `새 업적: ${names.join(" · ")}` : "";
};

/**
 * @param {{
 *   announce: (text: string) => void,
 *   hasGame: () => boolean,
 *   result: {
 *     level: (difficulty: import("../core/generator.js").Level) => Promise<boolean>,
 *     again: (game: Game) => Promise<boolean>,
 *     isFavorite: (game: Game) => boolean,
 *     favorite: (game: Game, on: boolean) => Promise<"ok" | "full" | "failed">,
 *     calendar: () => void,
 *     back: (from: LearningScreen, technique: string | null) => void,
 *     technique: (id: string) => void,
 *   },
 * }} o hasGame: 지금 풀 판이 있는가(읽기) · result: mountGame이 받은 결과 행동 그대로
 */
export const createResultCard = ({ announce, hasGame, result }) => {
  const card = $("result-card");
  const share = /** @type {HTMLButtonElement} */ ($("result-share"));
  const next = $("result-next");
  const extra = $("result-extra");
  const more = $("result-more-slot");
  const status = $("result-status");
  const dialog = /** @type {HTMLDialogElement} */ ($("result-tools"));
  /** 결과 카드의 새 판 요청이 진행 중이다(연타해도 한 번만 — 설계 §6-2) */
  let busy = false;

  /**
   * 결과 카드의 모든 버튼을 잠그거나(on) 풀어 준다. 이미 꺼져 있던 버튼(공유 등)은 풀 때도 꺼진 채로 둔다
   * @param {boolean} on
   */
  const lock = on => {
    for (const b of /** @type {NodeListOf<HTMLButtonElement>} */ (card.querySelectorAll("button"))) {
      if (on && !b.disabled) {
        b.dataset.locked = "1";
        b.disabled = true;
      } else if (!on && b.dataset.locked) {
        b.disabled = false;
        delete b.dataset.locked;
      }
    }
  };
  /** 패널 맨 아래 상태 줄에 쓴다. 빈 줄은 자리가 없고 맨 아래라 글이 생겨도 판과 버튼은 그대로다. 화면 밖이면 보일 만큼만 굴린다 */
  const say = (/** @type {string} */ text) => {
    status.textContent = text;
    if (text) status.scrollIntoView({ block: "nearest" });
  };
  /**
   * 결과 카드에서 새 판·같은 판을 요청한다. 진행 중에는 버튼이 잠겨 연타해도 한 번만 가고,
   * 못 열면 결과 화면과 기록을 그대로 두고 알린 뒤 다시 누를 수 있다
   * @param {() => boolean | void | Promise<boolean | void>} fn @param {string} failText @param {HTMLElement} back 실패하면 포커스를 돌려줄 곳
   */
  const run = async (fn, failText, back) => {
    if (busy || !hasGame()) return;
    busy = true;
    lock(true);
    status.textContent = "";
    let ok = true;
    try {
      ok = (await fn()) !== false;
    } catch {
      ok = false;
    }
    busy = false;
    lock(false);
    if (!ok && !card.hidden) {
      say(failText);
      announce(failText);
      back.focus({ preventScroll: true });
    }
  };
  /** 결과 카드 다음 버튼 이름(다음 퍼즐 · 다음 연습 · 다시 풀기) */
  const setNextLabel = (/** @type {string} */ text) => {
    /** @type {HTMLElement} */ (next.querySelector(".btn-label")).textContent = text;
  };

  /** 학습 화면에서 연 판은 그곳으로 돌아간다(기록은 이미 한 번 셌고, 돌아가도 다시 세지 않는다). 패널의 주 버튼 옆에 둔다 */
  const renderBack = (/** @type {import("../core/ledger.js").CompletionSource} */ origin) => {
    const from = RESULT_EXTRAS[origin.kind].includes("back") ? learningScreen(origin) : null;
    extra.replaceChildren(
      ...(from
        ? [
            button({
              id: "result-back",
              label: BACK_LABEL[from],
              icon: "arrow-left",
              onClick: () => result.back(from, origin.technique),
            }),
          ]
        : [])
    );
  };

  /**
   * "더 보기" 창의 보조 행동(설계 §6-2): 난이도 바꿔 풀기 · 같은 판 다시 · 즐겨찾기 · 달력 · (오답 횟수를 숨긴 판의) 실수 횟수 보기.
   * 어떤 행동이 있는지는 흐름(core/ledger.js RESULT_EXTRAS)이 정한다. 새 판을 여는 행동은 "이 판" 창처럼 창을 먼저 닫고 요청한다 —
   * 만드는 동안 패널이 잠기고, 못 열면 패널의 상태 줄에 알리고 "더 보기"로 초점이 돌아온다
   * @param {Game} g @param {import("../core/ledger.js").CompletionSource} origin @param {null | (() => string)} reveal
   * @param {HTMLElement} notice 창의 알림 칸 @param {HTMLElement} opener "더 보기" 버튼
   */
  const actionsOf = (g, origin, reveal, notice, opener) => {
    /** @type {HTMLElement[]} */
    const items = [];
    const extras = RESULT_EXTRAS[origin.kind];
    /** @param {() => Promise<boolean>} fn @param {string} failText */
    const request = (fn, failText) => {
      dialog.close();
      void run(fn, failText, opener);
    };
    if (extras.includes("level"))
      items.push(
        dropdown({
          id: "result-level",
          label: "난이도 바꿔 풀기",
          options: [
            { value: "", label: "난이도 바꾸기" },
            ...DIFFICULTY_ORDER.map(value => ({ value, label: levelName(value) })),
          ],
          value: "",
          onChange: value => {
            if (value) request(() => result.level(value), "새 퍼즐을 만들지 못했어요. 다시 골라 주세요.");
          },
        })
      );
    if (extras.includes("calendar"))
      items.push(
        button({
          id: "result-calendar",
          label: "달력",
          onClick: () => {
            dialog.close();
            result.calendar();
          },
        })
      );
    if (extras.includes("again"))
      items.push(
        button({
          id: "result-again",
          label: "같은 판 다시",
          icon: "restart",
          onClick: () => request(() => result.again(g), "같은 판을 열지 못했어요."),
        })
      );
    if (extras.includes("favorite")) {
      const star = button({
        id: "result-favorite",
        label: "즐겨찾기",
        icon: "star",
        class: "btn-toggle",
        "aria-pressed": String(result.isFavorite(g)),
        onClick: async () => {
          const on = star.getAttribute("aria-pressed") !== "true";
          const done = await result.favorite(g, on);
          if (done === "ok") star.setAttribute("aria-pressed", String(on));
          notice.textContent =
            done === "ok"
              ? on
                ? "즐겨찾기에 넣었어요. 원본 퍼즐이 보존돼요."
                : "즐겨찾기를 해제했어요."
              : done === "full"
                ? "즐겨찾기가 가득 찼어요."
                : "저장소에 쓰지 못했어요.";
        },
      });
      items.push(star);
    }
    if (reveal) {
      const show = button({
        id: "result-reveal",
        label: "실수 횟수 보기",
        onClick: () => {
          notice.textContent = reveal();
          show.disabled = true;
        },
      });
      items.push(show);
    }
    return items;
  };

  /** 창의 한 구역: 제목 + 내용 @param {string} title @param {...Node} nodes */
  const group = (title, ...nodes) =>
    el("section", { class: "tool-group" }, el("h3", { class: "records-subtitle", text: title }), ...nodes);

  /**
   * "더 보기" 버튼과 창을 새로 짓는다: 보조 행동 · 새 업적 전체 · 다음 업적 · 최근 흐름 · 퍼즐 분석(가장 어려운 해법·풀이기가 쓴 해법).
   * 담을 것이 하나도 없으면(출처 없는 연습 등) 버튼도 없다. 두 칸으로 놓일 때는 [행동·업적 | 흐름·분석]
   * @param {{ game: Game, origin: import("../core/ledger.js").CompletionSource, exercise: boolean, win: WinResult, reveal: null | (() => string) }} o
   */
  const renderMore = ({ game, origin, exercise, win, reveal }) => {
    const { achievements, recent, next: goal, averageBefore } = win;
    const opener = button({
      id: "result-more",
      label: "더 보기",
      icon: "more",
      "aria-haspopup": "dialog",
      onClick: () => {
        notice.textContent = "";
        dialog.showModal();
      },
    });
    const notice = el("p", { id: "result-tools-notice", class: "notice-slot", role: "status" });
    const actions = actionsOf(game, origin, reveal, notice, opener);
    const rating = el("p", { id: "result-rating", class: "result-rating", text: ratingLine(game) });
    const techniques = el("div", { id: "result-techniques", class: "result-rating result-techniques" });
    renderTechniques(techniques, exercise ? null : game.rating?.counts, result.technique);
    const doing = [
      ...(actions.length ? [group("다음 행동", el("div", { class: "actions-row" }, ...actions))] : []),
      ...(achievements.length
        ? [
            group(
              "새 업적",
              el("p", { id: "result-achievements-all", class: "result-note", text: achievements.join(" · ") })
            ),
          ]
        : []),
      ...(goal
        ? [group("다음 업적", el("ul", { id: "result-next-goal", class: "achievement-list" }, achievementRow(goal)))]
        : []),
    ];
    const facts = [
      ...(recent.length
        ? [group("최근 흐름", trendChart({ items: recent, attemptId: game.attemptId, averageBefore }))]
        : []),
      ...(rating.textContent || techniques.childNodes.length ? [group("퍼즐 분석", rating, techniques)] : []),
    ];
    const columns = [doing, facts].filter(groups => groups.length);
    if (!columns.length) return clearMore();
    fillDialog(dialog, {
      title: "결과 더 보기",
      body: el(
        "div",
        { class: "dialog-tools" },
        ...columns.map(groups => el("div", { class: "tool-column" }, ...groups))
      ),
      notice,
      actions: [],
      closeId: "result-tools-close",
    });
    more.replaceChildren(opener);
  };
  const clearMore = () => {
    more.replaceChildren();
    dialog.replaceChildren();
  };

  return {
    run,
    say,
    /**
     * "더 보기" 창은 끝난 판의 것이다: 판을 바꾸거나 게임 화면을 떠나면 닫는다(해법 상세의 "연습하기"처럼 창 위에서 떠나는 길).
     * 새 판을 놓는 game.start보다 먼저 닫아야 창의 시계 hold가 풀린 판에 포커스가 간다
     */
    closeMore: () => dialog.close(),
    /** 패널을 화면에 보일 만큼만 굴리고 주 버튼에 초점을 둔다(카드를 보이고 render한 뒤에 부른다) */
    focus() {
      card.scrollIntoView({ block: "nearest" });
      next.focus({ preventScroll: true });
    },
    /**
     * 완성 카드의 글을 채운다(카드를 보이거나 render·포커스를 하는 것은 호출자). 완료 기록(onWin)이 끝나 판이 그대로일 때만 부른다.
     * 보조 행동을 새로 짓는 일(잠금·요청 중 표시 해제 포함)도 여기서 한다
     * @param {{ game: Game, origin: import("../core/ledger.js").CompletionSource, exercise: boolean, showMistakes: boolean, win: WinResult,
     *   challenge?: import("../app/links.js").Challenge | null }} o challenge: 이 판에서 겨루던 도전 기록
     * @returns {string} 카드 제목(스크린 리더 안내에 쓴다)
     */
    showWin({ game, origin, exercise, showMistakes, win, challenge = null }) {
      const { isBest, previous, clean, isCleanBest, cleanPrevious, streak, daily, achievements, duplicate } = win;
      const { averageBefore } = win;
      const title = exercise ? "해법 적용 완료" : "완성";
      $("result-title").textContent = title;
      setNextLabel(nextLabelOf(origin.kind, origin.free));
      share.disabled = exercise;
      // 클래식(오답 횟수 숨김)에서는 결과에도 실수를 적지 않고, "실수 횟수 보기"를 눌러야 보인다(설계 §6-4)
      const summary = (/** @type {boolean} */ withMistakes) =>
        `${formatTime(game.elapsed)}${withMistakes ? ` · 실수 ${game.mistakes}` : ""}` +
        (game.hints ? ` · 힌트 ${game.hints}` : "");
      $("result-summary").textContent = summary(showMistakes);
      busy = false;
      lock(false);
      status.textContent = "";
      renderBack(origin);
      const reveal = () => {
        $("result-summary").textContent = summary(true);
        return `실수 ${game.mistakes}번`;
      };
      renderMore({ game, origin, exercise, win, reveal: showMistakes ? null : reveal });
      $("result-achievements").textContent = achievementLine(
        achievements,
        daily?.month ? monthBadgeLabel(daily.month) : "",
        win.themes
      );
      const note = [];
      // 직접 입력한 퍼즐: 기록에는 넣지 않는다
      if (game.custom) note.push("직접 입력한 퍼즐 · 기록에는 넣지 않아요");
      // 오늘의 퍼즐: 그날 처음이면 완료와 연속 일수, 다시 풀어 빨라졌으면 줄인 시간
      if (daily)
        note.push(
          daily.first
            ? `오늘의 퍼즐 완료${daily.streak > 1 ? ` · 연속 ${daily.streak}일` : ""}`
            : daily.isBest && daily.previous !== null
              ? `오늘의 퍼즐 기록 · ${formatTime(daily.previous - game.elapsed)} 단축`
              : "오늘의 퍼즐 다시 풀기"
        );
      if (isBest) note.push(previous === null ? "첫 기록" : `최고 기록 · ${formatTime(previous - game.elapsed)} 단축`);
      else if (isCleanBest)
        note.push(
          cleanPrevious === null
            ? "힌트 없이 첫 완성"
            : `힌트 없이 최고 기록 · ${formatTime(cleanPrevious - game.elapsed)} 단축`
        );
      if (isBest && clean) note.push("힌트 없이");
      if (streak > 1) note.push(`연속 ${streak}판`);
      // 같은 풀이 시도를 이미 기록했다(다른 탭에서 먼저 끝냈다): 기록은 한 번만 센다
      if (duplicate) note.push("이미 기록한 판이라 기록에 다시 넣지 않아요");
      const compare = challenge
        ? challengeLine(game.elapsed, challenge)
        : duplicate
          ? ""
          : averageLine(game.elapsed, averageBefore);
      writeNote($("result-note"), note, compare);
      return title;
    },
    /**
     * 실수 제한 카드의 글을 채운다(판은 이미 처음으로 되돌려 저장됐다). 보조 행동은 비우고, 요청 중 표시는 건드리지 않는다
     * @param {{ spent: number, count: number, shown: boolean }} o spent: 걸린 시간 · count: 실수 수 · shown: 실수 횟수를 보이는 설정
     */
    showFail({ spent, count, shown }) {
      $("result-title").textContent = shown ? `실수 ${count}번` : "실수 제한";
      setNextLabel("다시 풀기");
      share.disabled = true;
      extra.replaceChildren();
      status.textContent = "";
      $("result-summary").textContent = shown ? `${formatTime(spent)} · 실수 ${count}` : formatTime(spent);
      writeNote($("result-note"), ["실수 제한에 걸렸어요", "같은 판을 처음부터 다시 풀어요"], "");
      clearMore();
      $("result-achievements").textContent = "";
    },
  };
};

/** @typedef {ReturnType<typeof createResultCard>} ResultCard */
