// 첫 화면: [플레이 | 학습 | 기록] 탭, 대표 카드(이어서 하기 · 오늘의 퍼즐), 묶음별 난이도 목록(최고 기록), 다른 퍼즐 열기(번호 · 직접 입력)
import { MONTH_GOAL, monthStamps, totalWins } from "../core/records.js";
import { dailyLabel, monthBadgeLabel } from "../core/daily.js";
import { button, dropdown, menuRow, segmented, setSegmented, tabBar, textInput } from "./components.js";
import { icon as iconSvg } from "./icons.js";
import { byId as $, el, focusKey } from "./dom.js";
import { MAX_SEED, isSeed } from "../core/game.js";
import { formatTime } from "../core/time.js";
import { DIFFICULTY_GROUPS, DIFFICULTY_INFO, DIFFICULTY_ORDER, levelName, titleParts } from "./puzzle-names.js";

/** @typedef {import("../core/generator.js").Level} Difficulty */
/** @typedef {import("../core/records.js").Records} Records */

/** @typedef {"play" | "learn" | "records"} HomeTab */

/** 첫 화면 탭 — index.html 블록의 data-tab과 짝이다 */
const HOME_TABS = /** @type {const} */ ([
  ["play", "플레이"],
  ["learn", "학습"],
  ["records", "기록"],
]);

/** @param {import("../core/records.js").RecordEntry | undefined} r */
const recordMeta = r => (r && r.wins ? `최고 ${formatTime(/** @type {number} */ (r.best))} · 완료 ${r.wins}회` : "");

/**
 * @param {{
 *   onStart: (difficulty: Difficulty) => void,
 *   onOpen: (seed: number, difficulty: Difficulty) => void,
 *   onContinue: () => void,
 *   onDaily: () => void,
 *   onPaste: (text: string, accepted: () => void) => string,
 *   onEditor: () => void,
 * }} handlers
 */
export const mountHome = ({ onStart, onOpen, onContinue, onDaily, onPaste, onEditor }) => {
  const menu = $("menu");
  const blocks = /** @type {NodeListOf<HTMLElement>} */ (menu.querySelectorAll(":scope > [data-tab]"));
  /** 고른 탭. 이 문서 안에서만 기억한다(저장하지 않는다 — 다시 열면 플레이) @type {HomeTab} */
  let tab = "play";
  /** 탭마다 마지막으로 쓴 조작(focusKey) — 연 창·게임에서 돌아올 자리 @type {Partial<Record<HomeTab, string | null>>} */
  const lastUsed = {};

  /** @param {HomeTab} next */
  const selectTab = next => {
    tab = next;
    setSegmented(homeTabs, next);
    for (const block of blocks) block.inert = block.dataset.tab !== next;
  };
  const homeTabs = tabBar({
    id: "home-tabs",
    label: "첫 화면 구역",
    tabs: HOME_TABS,
    active: tab,
    onSelect: next => {
      selectTab(/** @type {HomeTab} */ (next));
      focusTab();
    },
  });
  const focusTab = () => /** @type {HTMLElement} */ (homeTabs.querySelector(`[data-value="${tab}"]`)).focus();
  $("home-tabs-slot").append(homeTabs);

  // 누른 조작을 처리하기 전에 적는다(처리하면서 줄을 다시 그리거나 화면을 바꾼다)
  for (const type of ["click", "focusin"])
    menu.addEventListener(
      type,
      e => {
        const control = /** @type {Element} */ (e.target).closest("button, input");
        if (control?.closest("[data-tab]")) lastUsed[tab] = focusKey(control);
      },
      { capture: true }
    );

  /** 게임에서 돌아왔을 때의 포커스: 플레이는 이어서 하기(없으면 첫 난이도), 학습·기록은 나갈 때 쓴 조작(없으면 탭) */
  const focusReturn = () => {
    if (tab === "play") {
      /** @type {HTMLElement | null} */ (
        menu.querySelector("#continue-card:not([hidden]) #continue-game, #mode-list .menu-row")
      )?.focus({ preventScroll: true });
      return;
    }
    const key = lastUsed[tab];
    const target = /** @type {HTMLElement | null} */ (key ? menu.querySelector(key) : null);
    if (target) target.focus();
    else focusTab();
  };

  const dailyInfo = $("daily-info");
  const dailyBadges = $("daily-badges");
  const dailyMonth = $("daily-month");
  const dailyButton = /** @type {HTMLButtonElement} */ ($("daily-puzzle"));
  const dailyAction = /** @type {HTMLElement} */ (dailyButton.querySelector(".daily-action"));
  dailyButton.addEventListener("click", onDaily);
  const linkRow = $("link-row");

  /**
   * 공유 링크로 받은 퍼즐: 진행 중인 판이 있어 바로 열지 않았을 때 맨 위에 한 줄(누르면 연다). null이면 없앤다
   * @param {null | { title: string, desc: string, onOpen: () => void }} incoming
   */
  const setIncoming = incoming => {
    linkRow.replaceChildren(
      ...(incoming
        ? [
            menuRow({
              id: "incoming-puzzle",
              title: incoming.title,
              desc: incoming.desc,
              meta: "받은 퍼즐",
              onClick: incoming.onOpen,
            }),
          ]
        : [])
    );
  };
  const list = $("mode-list");
  // 이어서 하기 카드: 진행 중인 판이 있을 때만 보인다(원칙 2의 예외 — design-rules 테스트의 "cont")
  const cont = $("continue-card");
  const contButton = /** @type {HTMLButtonElement} */ ($("continue-game"));
  const contInfo = $("continue-info");
  const contLeft = $("continue-left");
  const contTime = $("continue-time");
  const contProgress = $("continue-progress");
  const recordsMeta = $("records-meta");
  const openBox = $("open-by-number");

  contButton.addEventListener("click", onContinue);

  // 다른 퍼즐 열기: [번호로 열기 | 직접 입력] 탭. 고르지 않은 칸은 자리를 남긴 채 숨기고(inert) 포커스도 받지 않는다
  const panels = { number: $("open-panel-number"), custom: $("open-panel-custom") };
  const openTabs = segmented({
    id: "open-tabs",
    label: "여는 방법",
    options: [
      ["number", "번호로 열기"],
      ["custom", "직접 입력"],
    ],
    value: "number",
    arrows: true,
    onChange: v => {
      setSegmented(openTabs, v);
      for (const [key, panel] of Object.entries(panels)) panel.inert = key !== v;
    },
  });
  /** @type {HTMLElement} */ (panels.number.parentElement).before(openTabs);

  const difficultySelect = dropdown({
    id: "open-difficulty",
    label: "난이도",
    options: DIFFICULTY_ORDER.map(value => ({
      value,
      label: levelName(value),
      hint: DIFFICULTY_INFO[value].desc,
    })),
    value: "medium",
    onChange: () => {},
  });
  const seedInput = textInput({
    id: "open-seed",
    num: true,
    inputMode: "numeric",
    autocomplete: "off",
    placeholder: "퍼즐 번호",
    "aria-label": "퍼즐 번호",
    "aria-describedby": "open-seed-error",
  });
  const seedError = el("p", { id: "open-seed-error", class: "input-error", role: "status" });
  const open = () => {
    const text = seedInput.value.trim();
    const seed = Number(text);
    if (!/^\d{1,10}$/.test(text) || !isSeed(seed)) {
      seedInput.setAttribute("aria-invalid", "true");
      seedError.textContent = `퍼즐 번호는 1부터 ${MAX_SEED}까지의 숫자예요.`;
      seedInput.focus();
      return;
    }
    seedInput.removeAttribute("aria-invalid");
    seedError.textContent = "";
    onOpen(seed, /** @type {Difficulty} */ (difficultySelect.dataset.value));
  };
  seedInput.addEventListener("keydown", e => {
    if (e.key === "Enter") open();
  });
  openBox.append(
    difficultySelect,
    el("div", { class: "inline-control" }, seedInput, button({ id: "open-seed-go", label: "열기", onClick: open })),
    seedError
  );

  // 직접 입력: [81칸 붙여넣기 | 열기] + [판에 입력하기]
  const pasteInput = textInput({
    id: "paste-puzzle",
    num: true,
    autocomplete: "off",
    spellcheck: false,
    placeholder: "81칸 붙여넣기",
    "aria-label": "퍼즐 81칸(빈칸은 0이나 .)",
    "aria-describedby": "paste-puzzle-error",
  });
  const pasteError = el("p", { id: "paste-puzzle-error", class: "input-error", role: "status" });
  const openPaste = () => {
    const error = onPaste(pasteInput.value, () => {
      pasteInput.value = "";
    });
    if (error) {
      pasteInput.setAttribute("aria-invalid", "true");
      pasteInput.focus();
    } else pasteInput.removeAttribute("aria-invalid");
    pasteError.textContent = error;
  };
  pasteInput.addEventListener("keydown", e => {
    if (e.key === "Enter") openPaste();
  });
  $("custom-input").append(
    el(
      "div",
      { class: "inline-control" },
      pasteInput,
      button({ id: "paste-puzzle-go", label: "열기", onClick: openPaste })
    ),
    pasteError,
    button({ id: "open-editor", label: "판에 입력하기", icon: "edit", onClick: onEditor })
  );

  /**
   * @param {{
   *   records: Records,
   *   saved: null | { difficulty: Difficulty, seed: number, left: number, total: number, elapsed: number, daily: string | null, custom: boolean, puzzle: number[] },
   *   daily: { key: string, difficulty: Difficulty, done: number | null, streak: number, playing: boolean },
   * }} state
   *   daily.playing: 오늘 판을 푸는 중이다(현재 칸이든 보관함이든 — 다 푼 뒤 다시 푸는 중이어도)
   */
  const update = ({ records, saved, daily }) => {
    // 오늘의 퍼즐(설계 §4-5): 아직 · 푸는 중 · 완료 · 완료 뒤 다시 푸는 중. 완료 표시는 다시 풀어도 지우지 않는다
    const playing = daily.playing;
    const done = daily.done !== null;
    dailyInfo.textContent = `${dailyLabel(daily.key)} · ${levelName(daily.difficulty)}`;
    const month = daily.key.slice(0, 7);
    const stamps = monthStamps(records, month);
    dailyBadges.replaceChildren(
      done
        ? el(
            "span",
            { class: "badge" },
            iconSvg("check"),
            el("span", { class: "num", text: `완료 ${formatTime(/** @type {number} */ (daily.done))}` })
          )
        : el("span", { class: "badge is-soft", text: playing ? "푸는 중" : "아직 안 풀었어요" }),
      ...(done && playing ? [el("span", { class: "badge is-soft", text: "다시 푸는 중" })] : []),
      ...(daily.streak > 0 ? [el("span", { class: "badge is-soft num", text: `연속 ${daily.streak}일` })] : [])
    );
    // 이번 달 도장(제목 오른쪽, 카드 높이는 그대로): 채우면 배지 이름으로
    dailyMonth.replaceChildren(
      ...(stamps.earned
        ? [iconSvg("trophy"), el("span", { text: monthBadgeLabel(month) })]
        : [el("span", { text: `이번 달 ${stamps.days}/${MONTH_GOAL}` })])
    );
    dailyAction.textContent = playing ? "이어서 풀기" : done ? "다시 풀기" : "풀기";
    dailyButton.dataset.done = done ? "1" : "";
    // 진행 중인 판이 없으면 오늘의 퍼즐이 첫 화면의 주 동작이다(주 버튼은 늘 하나)
    dailyButton.classList.toggle("btn-primary", !saved);

    list.replaceChildren(
      ...DIFFICULTY_GROUPS.map(group =>
        el(
          "section",
          { class: "level-group", "aria-labelledby": `level-group-${group.id}`, "data-group": group.id },
          el("h3", { id: `level-group-${group.id}`, class: "level-group-title", text: group.name }),
          el(
            "div",
            { class: "menu-list level-grid" },
            ...group.levels.map(d =>
              menuRow({
                title: levelName(d),
                desc: DIFFICULTY_INFO[d].desc,
                meta: recordMeta(records.levels[d]),
                "data-difficulty": d,
                onClick: () => onStart(d),
              })
            )
          )
        )
      )
    );

    // 이어서 하기: 어떤 판인지 · 남은 칸 · 시간 · 진행률(처음 빈칸 중 채운 비율)
    cont.hidden = !saved;
    if (saved) {
      // 좁은 화면에서 줄이 바뀌어도 항목 하나("No. 123")는 끊기지 않게: 항목 안은 줄바꿈 없는 공백
      contInfo.textContent = titleParts(saved)
        .map(part => part.replace(/ /g, "\u00a0"))
        .join(" · ");
      contLeft.textContent = String(saved.left);
      contTime.textContent = formatTime(saved.elapsed);
      const pct = saved.total ? Math.round(((saved.total - saved.left) / saved.total) * 100) : 0;
      contProgress.setAttribute("aria-valuenow", String(pct));
      contProgress.setAttribute("aria-valuetext", `${saved.total - saved.left}/${saved.total}칸`);
      contProgress.style.setProperty("--progress", `${pct}%`);
    }
    const wins = totalWins(records);
    const streak = records.streak.current;
    recordsMeta.textContent = wins ? `완료 ${wins}회` + (streak > 1 ? ` · 연속 ${streak}판` : "") : "";
  };

  return { update, setIncoming, selectTab, focusReturn };
};
