// 첫 화면: 오늘의 퍼즐, 이어서 하기, 난이도 목록(최고 기록), 번호로 열기, 기록과 도구
import { totalWins } from "../core/records.js";
import { dailyLabel } from "../core/daily.js";
import { button, dropdown, menuRow, segmented, setSegmented, textInput } from "./components.js";
import { el } from "./dom.js";
import { MAX_SEED } from "../core/game.js";
import { formatTime } from "../core/time.js";
import { GLOSSARY_GROUPS } from "../core/glossary.js";
import { ALL_TECHNIQUE_BY_ID } from "../core/logic/extended.js";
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

const PRACTICE_TIERS = GLOSSARY_GROUPS.map(group => ({
  value: group.key,
  label: group.key === "extra" ? "확장" : group.name,
}));

/** @param {import("../core/records.js").RecordEntry | undefined} r */
const recordMeta = r => (r && r.wins ? `최고 ${formatTime(/** @type {number} */ (r.best))} · 완료 ${r.wins}회` : "");

/**
 * @param {{
 *   onStart: (difficulty: Difficulty) => void,
 *   onOpen: (seed: number, difficulty: Difficulty) => void,
 *   onContinue: () => void,
 *   onDaily: () => void,
 *   onPractice: (id: string) => void,
 *   onPaste: (text: string, accepted: () => void) => string,
 *   onEditor: () => void,
 * }} handlers
 */
export const mountHome = ({ onStart, onOpen, onContinue, onDaily, onPractice, onPaste, onEditor }) => {
  const dailyRow = /** @type {HTMLElement} */ (document.getElementById("daily-row"));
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
  const cont = /** @type {HTMLButtonElement} */ (document.getElementById("continue-game"));
  const contInfo = /** @type {HTMLElement} */ (document.getElementById("continue-info"));
  const recordsMeta = /** @type {HTMLElement} */ (document.getElementById("records-meta"));
  const openBox = /** @type {HTMLElement} */ (document.getElementById("open-by-number"));

  cont.addEventListener("click", onContinue);

  /** @param {string} tierKey @param {string} [initial] */
  const buildPracticeSelect = (tierKey, initial = "") => {
    const group = GLOSSARY_GROUPS.find(g => g.key === tierKey) ?? GLOSSARY_GROUPS[0];
    const options = group.ids.map(id => {
      const { name, en } = ALL_TECHNIQUE_BY_ID[id];
      return { value: id, label: name, hint: en && en !== name ? en : "" };
    });
    const value = group.ids.includes(initial) ? initial : group.ids[0];
    return dropdown({
      id: "practice-technique",
      label: "연습할 해법",
      options,
      value,
      onChange: () => {},
    });
  };

  let activeTier = GLOSSARY_GROUPS[0].key;
  let practiceSelect = buildPracticeSelect(activeTier, "hidden-single");
  const practiceTier = segmented({
    id: "practice-tier",
    label: "해법 등급",
    options: PRACTICE_TIERS,
    value: activeTier,
    onChange: next => {
      if (next === activeTier) return;
      activeTier = next;
      setSegmented(practiceTier, next);
      const nextSelect = buildPracticeSelect(next);
      practiceSelect.replaceWith(nextSelect);
      practiceSelect = nextSelect;
    },
  });
  /** @type {HTMLElement} */ (document.getElementById("practice-controls")).append(
    practiceTier,
    el(
      "div",
      { class: "inline-control" },
      practiceSelect,
      button({ id: "practice-start", label: "연습하기", onClick: () => onPractice(practiceSelect.dataset.value ?? "") })
    )
  );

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
   *   saved: null | { difficulty: Difficulty, seed: number, left: number, elapsed: number, daily: string | null, custom: boolean },
   *   daily: { key: string, difficulty: Difficulty, done: number | null, streak: number },
   * }} state
   */
  const update = ({ records, saved, daily }) => {
    // 오늘의 퍼즐: 풀었으면 그날 기록, 아직이면 연속 일수(이어 가는 중일 때)
    const playing = saved?.daily === daily.key;
    dailyRow.replaceChildren(
      menuRow({
        id: "daily-puzzle",
        title: "오늘의 퍼즐",
        desc: `${dailyLabel(daily.key)} · ${DIFFICULTY_INFO[daily.difficulty].name}${playing ? " · 푸는 중" : ""}`,
        meta:
          daily.done !== null
            ? `완료 ${formatTime(daily.done)}` + (daily.streak > 1 ? ` · 연속 ${daily.streak}일` : "")
            : daily.streak > 0
              ? `연속 ${daily.streak}일`
              : "",
        "data-done": daily.done !== null ? "1" : undefined,
        onClick: onDaily,
      })
    );
    list.replaceChildren(
      ...DIFFICULTY_ORDER.map(d =>
        menuRow({
          title: DIFFICULTY_INFO[d].name,
          desc: DIFFICULTY_INFO[d].desc,
          meta: recordMeta(records.levels[d]),
          "data-difficulty": d,
          onClick: () => onStart(d),
        })
      )
    );
    cont.hidden = !saved;
    // 좁은 화면에서 줄이 바뀌어도 항목 하나("No. 123", "남은 칸 43")는 끊기지 않게: 항목 안은 줄바꿈 없는 공백
    contInfo.textContent = saved
      ? [
          ...(saved.daily ? [`오늘의 퍼즐 ${dailyLabel(saved.daily)}`] : []),
          ...(saved.custom ? ["직접 입력"] : []),
          DIFFICULTY_INFO[saved.difficulty].name,
          ...(saved.custom ? [] : [`No. ${saved.seed}`]),
          formatTime(saved.elapsed),
          `남은 칸 ${saved.left}`,
        ]
          .map(part => part.replace(/ /g, "\u00a0"))
          .join(" · ")
      : "";
    const wins = totalWins(records);
    const streak = records.streak.current;
    recordsMeta.textContent = wins ? `완료 ${wins}회` + (streak > 1 ? ` · 연속 ${streak}판` : "") : "";
  };

  return { update, setIncoming };
};
