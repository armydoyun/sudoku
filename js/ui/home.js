// 첫 화면: 대표 카드(이어서 하기 · 오늘의 퍼즐), 묶음별 난이도 목록(최고 기록), 다른 퍼즐 열기(번호 · 직접 입력)
import { totalWins } from "../core/records.js";
import { dailyLabel } from "../core/daily.js";
import { button, dropdown, menuRow, segmented, setSegmented, textInput } from "./components.js";
import { icon as iconSvg } from "./icons.js";
import { el } from "./dom.js";
import { MAX_SEED } from "../core/game.js";
import { formatTime } from "../core/time.js";
import { LEVELS } from "../core/difficulty.js";

/** @typedef {import("../core/generator.js").Level} Difficulty */
/** @typedef {import("../core/records.js").Records} Records */

/** 난이도 이름과 설명(목록 줄·세그먼트·계기판이 같이 쓴다). 난이도는 꼭 필요한 해법으로 정한다 — docs/SOLVING_TECHNIQUES.md */
export const DIFFICULTY_INFO = Object.freeze({
  intro: { name: "입문", desc: "싱글 · 숫자 42개 이상 제공" },
  easy: { name: "쉬움", desc: "싱글 · 숫자 34~41개 제공" },
  medium: { name: "보통", desc: "중급 해법 1~2번" },
  "medium-plus": { name: "보통+", desc: "중급 해법 3번 이상" },
  hard: { name: "어려움", desc: "고급 해법 1번" },
  "hard-plus": { name: "어려움+", desc: "고급 해법 2번 이상" },
  expert: { name: "전문가", desc: "전문가 해법 1~2번" },
  "expert-plus": { name: "전문가+", desc: "전문가 해법 3번 이상" },
  master: { name: "마스터", desc: "확장 해법(지느러미 피시·3D Medusa·ALS 체인 등) 필요" },
});

export const DIFFICULTY_ORDER = LEVELS;

/** 첫 화면 난이도 목록의 묶음(필요한 해법 등급). 목록을 훑을 때 원하는 구간을 빨리 찾게 얇은 구분선으로 나눈다 */
export const DIFFICULTY_GROUPS = Object.freeze([
  { id: "basic", name: "기초", levels: ["intro", "easy"] },
  { id: "intermediate", name: "중급", levels: ["medium", "medium-plus"] },
  { id: "advanced", name: "고급", levels: ["hard", "hard-plus"] },
  { id: "expert", name: "전문가", levels: ["expert", "expert-plus", "master"] },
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
  const $ = (/** @type {string} */ id) => /** @type {HTMLElement} */ (document.getElementById(id));
  const dailyInfo = $("daily-info");
  const dailyBadges = $("daily-badges");
  const dailyButton = /** @type {HTMLButtonElement} */ ($("daily-puzzle"));
  const dailyAction = /** @type {HTMLElement} */ (dailyButton.querySelector(".daily-action"));
  dailyButton.addEventListener("click", onDaily);
  const linkRow = /** @type {HTMLElement} */ (document.getElementById("link-row"));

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
  const list = /** @type {HTMLElement} */ (document.getElementById("mode-list"));
  // 이어서 하기 카드: 진행 중인 판이 있을 때만 보인다(원칙 2의 예외 — design-rules 테스트의 "cont")
  const cont = $("continue-card");
  const contButton = /** @type {HTMLButtonElement} */ ($("continue-game"));
  const contInfo = $("continue-info");
  const contLeft = $("continue-left");
  const contTime = $("continue-time");
  const contProgress = $("continue-progress");
  const recordsMeta = /** @type {HTMLElement} */ (document.getElementById("records-meta"));
  const openBox = /** @type {HTMLElement} */ (document.getElementById("open-by-number"));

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
  /** @type {HTMLElement} */ ($("open-other-title").parentElement).append(openTabs);

  const difficultySelect = dropdown({
    id: "open-difficulty",
    label: "난이도",
    options: DIFFICULTY_ORDER.map(value => ({
      value,
      label: DIFFICULTY_INFO[value].name,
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
    if (!/^\d{1,10}$/.test(text) || seed < 1 || seed > MAX_SEED) {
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
  /** @type {HTMLElement} */ (document.getElementById("custom-input")).append(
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
   *   saved: null | { difficulty: Difficulty, seed: number, left: number, total: number, elapsed: number, daily: string | null, custom: boolean },
   *   daily: { key: string, difficulty: Difficulty, done: number | null, streak: number },
   * }} state
   */
  const update = ({ records, saved, daily }) => {
    // 오늘의 퍼즐: 완료 여부(완료 시간 · 푸는 중 · 아직)와 연속 일수를 배지로 나란히
    const playing = saved?.daily === daily.key;
    const done = daily.done !== null;
    dailyInfo.textContent = `${dailyLabel(daily.key)} · ${DIFFICULTY_INFO[daily.difficulty].name}`;
    dailyBadges.replaceChildren(
      done
        ? el(
            "span",
            { class: "badge" },
            iconSvg("check"),
            el("span", { class: "num", text: `완료 ${formatTime(/** @type {number} */ (daily.done))}` })
          )
        : el("span", { class: "badge is-soft", text: playing ? "푸는 중" : "아직 안 풀었어요" }),
      ...(daily.streak > 0 ? [el("span", { class: "badge is-soft num", text: `연속 ${daily.streak}일` })] : [])
    );
    dailyAction.textContent = done ? "다시 풀기" : playing ? "이어서 풀기" : "풀기";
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
            ...group.levels.map(level => {
              const d = /** @type {Difficulty} */ (level);
              return menuRow({
                title: DIFFICULTY_INFO[d].name,
                desc: DIFFICULTY_INFO[d].desc,
                meta: recordMeta(records.levels[d]),
                "data-difficulty": d,
                onClick: () => onStart(d),
              });
            })
          )
        )
      )
    );

    // 이어서 하기: 어떤 판인지 · 남은 칸 · 시간 · 진행률(처음 빈칸 중 채운 비율)
    cont.hidden = !saved;
    if (saved) {
      // 좁은 화면에서 줄이 바뀌어도 항목 하나("No. 123")는 끊기지 않게: 항목 안은 줄바꿈 없는 공백
      contInfo.textContent = [
        ...(saved.daily ? [`오늘의 퍼즐 ${dailyLabel(saved.daily)}`] : []),
        ...(saved.custom ? ["직접 입력"] : []),
        DIFFICULTY_INFO[saved.difficulty].name,
        ...(saved.custom ? [] : [`No. ${saved.seed}`]),
      ]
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

  return { update, setIncoming };
};
