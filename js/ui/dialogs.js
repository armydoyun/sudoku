// 대화상자: 설정(플레이 · 화면 · 조작 · 힌트 · 데이터) · 기록 · 조작법. 모양은 fillDialog(머리·몸통·발) 하나로 같다.
import {
  button,
  choiceCards,
  confirmButton,
  dropdown,
  fileButton,
  segmented,
  setSegmented,
  tabBar,
  toggle,
} from "./components.js";
import { el, fieldRow, focusKey, restoreFocus } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { ACTIONS, DEFAULT_KEYMAP, SLOTS, assignKey, clearKey, keyLabel } from "../input/keymap.js";
import { keycap, keyGuideRows } from "./keycap.js";
import { formatTime } from "../core/time.js";
import { averageTime } from "../core/records.js";
import { achievementProgress } from "../core/achievements.js";
import { shownTheme, themeProgress } from "../core/themes.js";
import { backupProblem } from "../core/backup.js";
import { icon } from "./icons.js";
import { LIMIT_SCOPE, applyPreset, mistakeAdvice, presetOf } from "../app/settings.js";
import { DIFFICULTY_ORDER, levelName } from "./puzzle-names.js";

/** @typedef {import("../app/settings.js").Settings} Settings */
/** @typedef {import("../core/records.js").Records} Records */
/** @typedef {import("../core/achievements.js").AchievementContext} AchievementContext */
/** @typedef {import("../input/keymap.js").ActionId} ActionId */

/**
 * 연 버튼으로 포커스를 돌려주는 모달 열기
 * @param {HTMLDialogElement} dialog
 */
const openModal = dialog => {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), { once: true });
  dialog.showModal();
};

const notice = () => el("p", { class: "notice-slot", role: "status" });

/** 설정 분류(UI-04 D04). 조작의 값은 "keys"다 — 조작법의 "키 바꾸기"가 이 이름으로 연다 */
const SETTINGS_TABS = /** @type {const} */ ([
  ["play", "플레이"],
  ["screen", "화면"],
  ["keys", "조작"],
  ["hint", "힌트"],
  ["data", "데이터"],
]);

/** @typedef {typeof SETTINGS_TABS[number][0]} SettingsTab */

/**
 * 설정 대화상자: 분류 탭 다섯. 키 배치(조작)는 tetri-sharp처럼 칸을 누르고 원하는 키를 누른다.
 * 키를 기다리는 동안의 입력은 캡처 단계에서 먼저 받아 게임 키 처리로 넘어가지 않게 한다 → 한 번만 붙인다(mount).
 * @param {HTMLDialogElement} dialog
 * @param {{ getSettings: () => Settings, getRecords: () => Records, onChange: (next: Settings) => void, data: () => DataActions }} o
 *   getRecords: 바탕 테마의 잠금·진행을 계산한다
 *   data: 데이터 분류의 동작. 그릴 때마다 부른다(저장 방식 전환 안내는 이 창을 붙인 뒤에 정해진다)
 */
export const mountSettings = (dialog, { getSettings, getRecords, onChange, data }) => {
  /** @type {SettingsTab} */
  let tab = "play";
  /** 키를 기다리는 칸 */
  let capture = /** @type {null | { action: ActionId, slot: number }} */ (null);
  const status = notice();

  /** @param {Partial<Settings>} patch */
  const set = patch => onChange({ ...getSettings(), ...patch });

  /**
   * 켜기/끄기 한 줄
   * @param {string} id @param {boolean} checked @param {string} label @param {string} hint @param {(on: boolean) => void} change
   */
  const switchRow = (id, checked, label, hint, change) =>
    fieldRow({ id, label, hint, control: toggle({ id, checked, onChange: change }) });

  /** 플레이: 프리셋과 그 프리셋이 한꺼번에 바꾸는 다섯 가지. 하나를 바꾸면 프리셋 표시도 다시 그린다 */
  const playSection = () => {
    const current = getSettings();
    /** @param {Partial<Settings>} patch */
    const change = patch => {
      set(patch);
      render();
    };
    const mistakes = dropdown({
      id: "set-mistakes",
      label: "실수 표시",
      options: [
        { value: "conflicts", label: "겹치는 숫자", hint: "같은 줄·칸·상자에 같은 숫자가 있으면" },
        { value: "wrong", label: "정답과 다른 숫자", hint: "정답과 다르면 바로" },
        { value: "off", label: "표시 안 함", hint: "칸을 붉게 표시하지 않아요" },
      ],
      value: current.mistakes,
      onChange: v => change({ mistakes: v }),
    });
    const limit = segmented({
      id: "set-mistake-limit",
      label: "실수 제한",
      wrap: true,
      options: [
        ["0", "없음"],
        ["3", "3번"],
        ["5", "5번"],
      ],
      value: String(current.mistakeLimit),
      onChange: v => {
        setSegmented(limit, v);
        change({ mistakeLimit: /** @type {Settings["mistakeLimit"]} */ (Number(v)) });
      },
    });
    const preset = segmented({
      id: "set-preset",
      label: "플레이 프리셋",
      wrap: true,
      options: [
        ["comfort", "편안함"],
        ["classic", "클래식"],
      ],
      value: presetOf(current),
      onChange: v => {
        onChange(applyPreset(getSettings(), /** @type {"comfort" | "classic"} */ (v)));
        render();
      },
    });
    const limitHint = "정답과 다른 숫자를 넣은 횟수로 세요. 제한에 닿으면 같은 판을 처음부터 풀어요(해법 연습 제외).";
    const advice = mistakeAdvice(current);
    return el(
      "section",
      { class: "field-section" },
      fieldRow({
        id: "set-preset",
        label: "플레이 프리셋",
        hint:
          presetOf(current) === "custom"
            ? "지금은 개별 설정이에요. 고르면 아래 다섯 가지가 한꺼번에 바뀌어요."
            : presetOf(current) === "classic"
              ? "클래식: 정답에 이어지는 표시·오답 횟수·실수 제한·자동 후보·메모 정리를 모두 꺼요."
              : "편안함: 겹치는 숫자만 표시하고 메모를 자동으로 정리해요(기본값).",
        reserveHints: [
          "지금은 개별 설정이에요. 고르면 아래 다섯 가지가 한꺼번에 바뀌어요.",
          "클래식: 정답에 이어지는 표시·오답 횟수·실수 제한·자동 후보·메모 정리를 모두 꺼요.",
          "편안함: 겹치는 숫자만 표시하고 메모를 자동으로 정리해요(기본값).",
        ],
        control: preset,
      }),
      fieldRow({
        id: "set-mistakes",
        label: "실수 표시",
        hint: "칸을 붉게 표시하는 기준이에요. ‘정답과 다른 숫자’나 실수 제한이 아니면 오답 횟수는 완료 후에 보여요.",
        control: mistakes,
      }),
      fieldRow({
        id: "set-mistake-limit",
        label: "실수 제한",
        hint: `${advice || limitHint} ${LIMIT_SCOPE}`,
        reserveHints: [
          limitHint,
          mistakeAdvice({ ...current, mistakes: "off", showMistakes: false, mistakeLimit: 3 }),
          mistakeAdvice({ ...current, mistakes: "conflicts", showMistakes: false, mistakeLimit: 3 }),
          mistakeAdvice({ ...current, mistakes: "conflicts", showMistakes: true, mistakeLimit: 3 }),
        ].map(text => `${text} ${LIMIT_SCOPE}`),
        control: limit,
      }),
      switchRow(
        "set-show-mistakes",
        current.showMistakes,
        "오답 횟수 표시",
        "숫자는 ‘정답과 다른 숫자’ 표시나 실수 제한일 때 보이고, 그 밖에는 ‘완료 후’예요. 꺼도 기록을 위해 세요.",
        on => change({ showMistakes: on })
      ),
      switchRow(
        "set-autoclear",
        current.autoClearNotes,
        "메모 자동 정리",
        "같은 줄·칸·상자에 놓인 숫자는 메모에서 가린다. 지우지 않으므로 숫자를 지우면 다시 보인다",
        on => change({ autoClearNotes: on })
      ),
      // 풀이 도구의 스위치(js/ui/game.js #auto-candidates)와 같은 값·같은 이름이다(F3)
      switchRow(
        "set-auto-candidates",
        current.autoCandidates,
        "자동 후보 보기",
        "메모 안 한 칸에 후보를 옅게 보여요. 비운 칸은 그대로예요. 게임 중에는 풀이 도구에서도 바꿔요.",
        on => change({ autoCandidates: on })
      )
    );
  };

  /** 바탕 테마의 견본: 그 테마의 바탕·표면 위에 판 한 조각(색은 견본의 data-theme이 정한다) */
  const themeSwatch = (/** @type {string} */ id) =>
    el(
      "span",
      { class: "theme-swatch", "data-theme": id, "aria-hidden": "true" },
      el("span", { class: "swatch-board" }, ...Array.from({ length: 9 }, () => el("i")))
    );

  /** 바탕: 기록으로 여는 색 묶음. 잠긴 것은 조건과 진행을 보인다. 고른 것이 잠기면 화면은 기본이고 설정값은 남는다 */
  const themeRow = () => {
    const chosen = getSettings().theme;
    const progress = themeProgress(getRecords());
    const shown = shownTheme(getRecords(), chosen);
    const waiting = progress.find(t => t.id === chosen && !t.open);
    const usual = "바탕색만 바뀌어요. 오늘의 퍼즐을 풀면 새 바탕이 열려요.";
    const back = (/** @type {string} */ name) => `고른 바탕(${name})은 조건을 다시 채우면 돌아와요.`;
    return fieldRow({
      id: "set-theme",
      label: "바탕",
      className: "is-wide",
      hint: waiting ? back(waiting.name) : usual,
      reserveHints: [usual, ...progress.slice(1).map(t => back(t.name))],
      control: choiceCards({
        id: "set-theme",
        label: "바탕",
        value: shown,
        options: progress.map(t => ({
          value: t.id,
          title: t.name,
          desc: t.open ? t.feel : t.condition,
          preview: themeSwatch(t.id),
          status: t.open ? "" : `${t.value}/${t.goal}`,
          locked: !t.open,
        })),
        onChange: v => {
          set({ theme: /** @type {Settings["theme"]} */ (v) });
          render();
        },
      }),
    });
  };

  /** 화면: 보이는 것만 바꾼다(풀이·기록과 무관) */
  const screenSection = () => {
    const current = getSettings();
    const scheme = segmented({
      id: "set-scheme",
      label: "화면 색",
      wrap: true,
      options: [
        ["system", "시스템"],
        ["light", "라이트"],
        ["dark", "다크"],
      ],
      value: current.scheme,
      onChange: v => {
        setSegmented(scheme, v);
        set({ scheme: /** @type {Settings["scheme"]} */ (v) });
      },
    });
    const pad = segmented({
      id: "set-pad",
      label: "숫자 패드",
      wrap: true,
      options: [
        ["auto", "자동"],
        ["show", "보이기"],
        ["hide", "숨기기"],
      ],
      value: current.pad,
      onChange: v => {
        setSegmented(pad, v);
        set({ pad: /** @type {Settings["pad"]} */ (v) });
      },
    });
    return el(
      "section",
      { class: "field-section" },
      fieldRow({ id: "set-scheme", label: "화면 색", hint: "시스템은 기기 설정을 따른다", control: scheme }),
      themeRow(),
      switchRow("set-same", current.highlightSame, "같은 숫자 강조", "고른 칸과 같은 숫자를 옅게 칠한다", on =>
        set({ highlightSame: on })
      ),
      switchRow("set-timer", current.showTimer, "시간 표시", "꺼도 기록은 남는다", on => set({ showTimer: on })),
      fieldRow({
        id: "set-pad",
        label: "숫자 패드",
        hint: "자동은 마우스·키보드 기기에서 숨겨요. 칸을 오른쪽 클릭해 숫자판을 열 수 있어요.",
        control: pad,
      })
    );
  };

  /** 힌트: 설명을 얼마나, 몇 단계로 보일지 */
  const hintSection = () => {
    const current = getSettings();
    const hintDetail = segmented({
      id: "set-hint-detail",
      label: "힌트 설명",
      options: [
        ["full", "자세히"],
        ["brief", "요약"],
      ],
      value: current.hintDetail,
      onChange: v => {
        setSegmented(hintDetail, v);
        set({ hintDetail: /** @type {Settings["hintDetail"]} */ (v) });
      },
    });
    return el(
      "section",
      { class: "field-section" },
      fieldRow({
        id: "set-hint-detail",
        label: "힌트 설명",
        hint: "자세히는 근거를 단계별로, 요약은 핵심 규칙과 결론을 보여 줘요",
        control: hintDetail,
      }),
      switchRow(
        "set-hint-staged",
        current.hintStaged,
        "단계별 힌트",
        "해법 이름, 살펴볼 곳, 근거, 결론 순서로 한 단계씩만 보여 줘요. 결론은 마지막 장면에서만 나와요",
        on => set({ hintStaged: on })
      )
    );
  };

  /** 조작: 입력 방식 두 줄 + 키 배치 표 */
  const inputSection = () => {
    const current = getSettings();
    return el(
      "section",
      { class: "field-section" },
      switchRow(
        "set-digit-first",
        current.inputOrder === "digit",
        "숫자 우선 입력",
        "숫자 키나 패드로 고른 뒤 빈칸을 눌러 적용해요. 같은 숫자나 Esc로 해제해요. 채운 칸은 고른 칸에 적용 버튼이나 Enter로 고쳐요.",
        on => set({ inputOrder: on ? "digit" : "cell" })
      ),
      switchRow(
        "set-edit-advance",
        current.editAdvance,
        "직접 입력 자동 이동",
        "직접 입력에서 숫자를 넣으면 다음 칸으로 가요. 마지막 칸에서 멈추고, 지우기·붙여넣기·되돌리기에서는 움직이지 않아요.",
        on => set({ editAdvance: on })
      )
    );
  };

  /** 키 배치 표: [동작 | 기본 키 | 보조 키]. 칸(.key-slot, 특수 버튼)을 누르면 키를 기다린다 */
  const keysSection = () => {
    const { keymap } = getSettings();
    return el(
      "section",
      { id: "settings-keys", class: "field-section" },
      el("h3", { class: "records-subtitle", text: "키 배치" }),
      el("p", {
        class: "field-help",
        text: "칸을 누르고 원하는 키를 누르세요. Backspace는 칸 비우기, Esc는 취소. 숫자 1–9 넣기, 0 지우기, Shift+숫자, Esc 메뉴로, Ctrl+Z 되돌리기는 바꿀 수 없어요.",
      }),
      el(
        "div",
        { class: "field-row key-row key-head", "aria-hidden": "true" },
        el("span", { text: "동작" }),
        el("span", { text: "기본 키" }),
        el("span", { text: "보조 키" })
      ),
      ...ACTIONS.map(action =>
        el(
          "div",
          { class: "field-row key-row" },
          el("span", { class: "field-label", text: action.label }),
          ...Array.from({ length: SLOTS }, (_, slot) => {
            const code = keymap[action.id][slot];
            const waiting = capture?.action === action.id && capture.slot === slot;
            const name = code === undefined ? "없음" : keyLabel(code);
            const btn = el("button", {
              type: "button",
              class: `key-slot${waiting ? " is-waiting" : ""}${code === undefined ? " is-empty" : ""}`,
              "data-action": action.id,
              "data-slot": String(slot),
              "aria-label": `${action.label} ${slot + 1}번 키: ${waiting ? "키를 누르세요" : name}`,
            });
            // 좁은 칸에도 들어가게 짧게. 무엇을 기다리는지는 aria-label과 위 안내에 있다.
            if (waiting) btn.textContent = "누르세요";
            else if (code !== undefined) btn.append(keycap(code));
            else btn.textContent = "없음";
            btn.addEventListener("click", () => startCapture(action.id, slot));
            return btn;
          })
        )
      )
    );
  };

  const slotSelector = (/** @type {{ action: string, slot: number }} */ c) =>
    `.key-slot[data-action="${c.action}"][data-slot="${c.slot}"]`;

  /** @type {Record<SettingsTab, () => HTMLElement[]>} */
  const sections = {
    play: () => [playSection()],
    screen: () => [screenSection()],
    keys: () => [inputSection(), keysSection()],
    hint: () => [hintSection()],
    data: () => dataSections(data(), status),
  };

  /** @param {number} [scroll] 몸통 스크롤. 같은 분류를 다시 그리면 보던 자리, 분류를 바꾸면 맨 위(0) */
  const render = (scroll = dialog.querySelector(".dialog-body")?.scrollTop ?? 0) => {
    const focused = dialog.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const tabs = tabBar({
      tabs: SETTINGS_TABS,
      active: tab,
      onSelect: next => {
        tab = /** @type {SettingsTab} */ (next);
        capture = null;
        status.textContent = "";
        render(0);
        /** @type {HTMLElement | null} */ (dialog.querySelector(`.dialog-tabs [data-value="${next}"]`))?.focus();
      },
    });
    const actions =
      tab === "keys"
        ? [
            confirmButton({
              id: "keys-reset",
              label: "키 초기화",
              confirmLabel: "정말 초기화",
              icon: "restart",
              onConfirm: () => {
                capture = null;
                set({ keymap: { ...DEFAULT_KEYMAP } });
                status.textContent = "키 배치를 기본값으로 되돌렸어요.";
                render();
                /** @type {HTMLElement | null} */ (dialog.querySelector("#keys-reset"))?.focus();
              },
            }),
          ]
        : [];
    const body = el("div", {}, ...sections[tab]());
    fillDialog(dialog, { title: "설정", body, notice: status, actions, closeId: "settings-close", tabs });
    body.scrollTop = scroll;
    if (dialog.open && !dialog.contains(document.activeElement)) restoreFocus(dialog, focused);
  };

  /** @param {ActionId} action @param {number} slot */
  const startCapture = (action, slot) => {
    capture = { action, slot };
    status.textContent = "";
    render();
    /** @type {HTMLElement | null} */ (dialog.querySelector(slotSelector(capture)))?.focus();
  };

  const endCapture = () => {
    const last = capture;
    capture = null;
    render();
    if (last) /** @type {HTMLElement | null} */ (dialog.querySelector(slotSelector(last)))?.focus();
  };

  // 캡처 단계에서 먼저 받아 게임 키 처리(js/ui/game.js)로 넘어가지 않게 한다.
  window.addEventListener(
    "keydown",
    e => {
      if (!dialog.open || !capture) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.repeat) return;
      const { action, slot } = capture;
      const { keymap } = getSettings();
      if (e.code === "Escape") return endCapture();
      if (e.code === "Backspace" && keymap[action][slot] !== undefined) {
        set({ keymap: clearKey(keymap, action, slot) });
        status.textContent = "";
        return endCapture();
      }
      const result = assignKey(keymap, action, slot, e.code);
      if (result.rejected) {
        status.textContent = `‘${keyLabel(e.code)}’ 키는 고정 키라 쓸 수 없어요. 다른 키를 눌러 주세요.`;
        return;
      }
      set({ keymap: result.keymap });
      const moved = result.movedFrom && ACTIONS.find(a => a.id === result.movedFrom);
      status.textContent = moved ? `‘${keyLabel(e.code)}’ 키를 ‘${moved.label}’에서 옮겼어요.` : "";
      endCapture();
    },
    { capture: true }
  );

  // 키를 기다리는 중의 Esc는 대화상자를 닫지 않고 입력만 취소한다.
  dialog.addEventListener("cancel", e => {
    if (capture) e.preventDefault();
  });
  dialog.addEventListener("close", () => {
    capture = null;
    status.textContent = "";
  });

  return {
    /** @param {SettingsTab} [startTab] 정하면 그 분류로(없으면 마지막에 본 분류) */
    open(startTab) {
      capture = null;
      status.textContent = "";
      if (startTab) tab = startTab;
      render(0);
      openModal(dialog);
      // "키 바꾸기"로 왔으면 키 배치 표부터 보인다(입력 방식 두 줄 아래에 있다)
      if (startTab === "keys") dialog.querySelector("#settings-keys")?.scrollIntoView({ block: "start" });
    },
  };
};

/**
 * 업적 목록: 줄마다 [아이콘(얻음 체크 · 아직 자물쇠) | 이름·설명 | 진행 n/m]
 * @param {AchievementContext} ctx
 */
const achievementList = ctx =>
  el("ul", { class: "achievement-list", "aria-label": "업적" }, ...achievementProgress(ctx).map(achievementRow));

/**
 * 업적 한 줄(기록 창의 목록과 결과 "더 보기" 창의 다음 업적이 같이 쓴다)
 * @param {ReturnType<typeof achievementProgress>[number]} a
 */
export const achievementRow = a =>
  el(
    "li",
    { class: `achievement${a.done ? " is-done" : ""}`, "data-achievement": a.id },
    icon(a.done ? "check" : "lock"),
    el("span", { class: "achievement-text" }, el("strong", { text: a.name }), el("small", { text: a.desc })),
    el("span", { class: "achievement-progress num", text: a.done ? "완료" : `${a.value}/${a.goal}` })
  );

/**
 * 기록: 요약(연속 완료·힌트 없이·완벽한 판·오늘의 퍼즐·업적) + 난이도마다 카드 [이름 · 완료 n회 / 최고 | 힌트 없이 | 평균](완료 0회면 이름 줄만) + 업적 목록.
 * 없는 값은 "-". 좁은 화면에서도 넘치지 않게 표 대신 카드(세 칸 격자)로 쌓는다.
 * @param {AchievementContext} ctx
 */
const recordsBody = ctx => {
  const { records } = ctx;
  const time = (/** @type {number | null} */ ms) => (ms ? formatTime(ms) : "-");
  /** @param {Array<[string, string, string]>} stats [이름, 값, data-stat] */
  const statGrid = (cls, stats) =>
    el(
      "dl",
      { class: cls },
      ...stats.map(([label, value, key]) =>
        el("div", { "data-stat": key }, el("dt", { text: label }), el("dd", { class: "num", text: value }))
      )
    );
  const clean = Object.values(records.levels).reduce((n, r) => n + r.cleanWins, 0);
  const perfect = Object.values(records.levels).reduce((n, r) => n + r.perfectWins, 0);
  const progress = achievementProgress(ctx);
  const summary = statGrid("record-summary", [
    ["연속 완료", `${records.streak.current}판`, "streak"],
    ["최고 연속", `${records.streak.best}판`, "streak-best"],
    ["힌트 없이", `${clean}회`, "clean"],
    ["완벽한 판", `${perfect}회`, "perfect"],
    ["매일 최고", `${records.daily.best}일`, "daily-best"],
    ["업적", `${progress.filter(a => a.done).length}/${progress.length}`, "achievements"],
  ]);
  const levels = DIFFICULTY_ORDER.map(d => {
    const r = records.levels[d];
    return el(
      "section",
      { class: "record-level", "data-difficulty": d, "aria-label": levelName(d) },
      el(
        "div",
        { class: "record-level-head" },
        el("strong", { text: levelName(d) }),
        el("span", { "data-stat": "wins", text: `완료 ${r?.wins ?? 0}회` })
      ),
      // 완료한 적 없는 난이도는 "-"만 늘어놓지 않고 이름 · 완료 0회 한 줄로 둔다
      ...(r?.wins
        ? [
            statGrid("record-stats", [
              ["최고", time(r.best), "best"],
              ["힌트 없이", time(r.cleanBest), "clean-best"],
              ["평균", time(averageTime(r)), "average"],
            ]),
          ]
        : [])
    );
  });
  return el(
    "section",
    { class: "field-section records" },
    summary,
    el(
      "div",
      { class: "record-columns" },
      el(
        "section",
        { "aria-labelledby": "records-levels-title" },
        el("h3", { id: "records-levels-title", class: "records-subtitle", text: "난이도별 기록" }),
        el("div", { class: "record-levels" }, ...levels),
        el("p", {
          class: "field-help",
          text: "같은 퍼즐을 다시 풀어 끝내도 완료 횟수와 연속 완료에 들어가요. 오늘의 퍼즐은 그날 한 번만 연속 일수에 더하고 더 빠른 시간만 남겨요. 직접 입력과 해법 연습은 집계에 넣지 않아요. 값·메모를 손댄 판을 지우거나 처음부터 다시 풀거나 실수 제한에 걸리면 연속 완료가 끊겨요. 완료한 퍼즐 이력을 지워도 기록과 업적은 그대로예요.",
        })
      ),
      el(
        "section",
        { "aria-labelledby": "records-achievements-title" },
        el("h3", { id: "records-achievements-title", class: "records-subtitle", text: "업적" }),
        achievementList(ctx)
      )
    )
  );
};

/**
 * @typedef {{
 *   onExport: () => Promise<import("../app/backup.js").BackupDownload>,
 *   onCheck: (text: string) => import("../core/backup.js").BackupCheck,
 *   onRestore: (data: Record<string, unknown>) => Promise<boolean>,
 *   onReset: () => Promise<boolean>,
 *   onSwitch?: () => void,
 * }} DataActions
 *   onExport: 백업 파일을 내려받는다 · onCheck: 고른 파일을 읽어 본다 · onRestore: 그 백업으로 바꾼다(성공하면 다시 연다) ·
 *   onReset: 기록을 지운다(저장하지 못하면 false) ·
 *   onSwitch: 저장 방식 전환 안내를 연다(전환 조건을 갖춘 시험 조립에서만 있다. 없으면 명령을 내지 않는다)
 */

/**
 * 백업 칸: 파일로 내보내기 · 파일에서 가져오기 → 무엇이 들었는지 보이고 → 두 번 눌러 바꾸기
 * @param {DataActions} actions @param {HTMLElement} status
 */
const backupSection = (actions, status) => {
  /** @type {Record<string, unknown> | null} */
  let picked = null;
  const restore = confirmButton({
    id: "backup-restore",
    label: "이 백업으로 바꾸기",
    confirmLabel: "정말 바꾸기",
    disabled: true,
    onConfirm: async () => {
      if (picked && !(await actions.onRestore(picked)))
        status.textContent = "백업을 저장하지 못했어요. 지금 기록은 그대로예요. 저장 공간을 확인해 주세요.";
    },
  });
  const exportButton = button({
    id: "backup-export",
    label: "파일로 내보내기",
    icon: "download",
    onClick: async () => {
      const { downloaded, complete } = await actions.onExport();
      status.textContent = !downloaded
        ? "백업 파일을 만들지 못했어요."
        : complete
          ? "백업 파일을 내려받았어요. 안전한 곳에 보관해 주세요."
          : "백업 파일을 내려받았어요. 전체 내용은 확인되지 않았어요.";
    },
  });
  const importButton = fileButton({
    id: "backup-import",
    label: "파일에서 가져오기",
    icon: "upload",
    accept: ".json,application/json",
    onFile: async file => {
      const check = actions.onCheck(await file.text().catch(() => ""));
      if (!restore.isConnected) return; // 읽는 사이에 분류를 바꿨다: 보이지 않는 버튼을 누르라고 알리지 않는다
      if (check.ok === false) {
        picked = null;
        restore.disabled = true;
        status.textContent = backupProblem(check.reason);
        return;
      }
      picked = check.data;
      restore.disabled = false;
      status.textContent = `${check.savedAt ? `${check.savedAt.slice(0, 10)}에 만든 ` : ""}백업이에요(완료 ${check.wins}판 · 해법 연습 ${check.practice}개${check.unreadable ? ` · 읽지 못하는 보관 판 ${check.unreadable}개는 그대로 옮겨요` : ""}). 지금 기록을 이 백업으로 바꾸려면 "이 백업으로 바꾸기"를 두 번 누르세요.`;
    },
  });
  return el(
    "section",
    { class: "backup", "aria-label": "백업" },
    el("h3", { class: "records-subtitle", text: "백업" }),
    el("p", {
      class: "field-help",
      text: "기록만이 아니라 설정·진행 중인 판·보관함·해법 연습 진행까지 파일 하나에 담아요. 브라우저 데이터를 지우거나 기기를 바꿀 때 이 파일로 되살릴 수 있어요. 백업으로 바꾸면 지금 것은 모두 백업의 것으로 바뀌어요.",
    }),
    el(
      "div",
      { class: "backup-actions" },
      exportButton,
      importButton,
      restore,
      ...(actions.onSwitch
        ? [button({ id: "backup-switch", label: "저장 방식 전환 안내", icon: "restart", onClick: actions.onSwitch })]
        : [])
    )
  );
};

/**
 * 기록 지우기 칸: 되돌릴 수 없으므로 데이터 분류의 맨 끝에 두고 두 번 눌러 확정한다
 * @param {DataActions} actions @param {HTMLElement} status
 */
const resetSection = (actions, status) =>
  el(
    "section",
    { class: "records-clear", "aria-label": "기록 지우기" },
    el("h3", { class: "records-subtitle", text: "기록 지우기" }),
    el("p", {
      class: "field-help",
      text: "난이도별 완료 횟수·최고 시간, 연속 완료, 오늘의 퍼즐 기록(달력)과 월 완주 배지, 거기서 얻은 업적을 지워요. 설정·진행 중인 판·보관함·완료한 퍼즐·해법 연습은 그대로예요. 되돌릴 수 없으니 먼저 백업을 내보내 두세요.",
    }),
    el(
      "div",
      { class: "backup-actions" },
      confirmButton({
        id: "records-reset",
        label: "기록 지우기",
        confirmLabel: "정말 지우기",
        onConfirm: async () => {
          status.textContent = (await actions.onReset())
            ? "기록을 지웠어요."
            : "기록을 지우지 못했어요. 저장 공간을 확인해 주세요.";
        },
      })
    )
  );

/** 설정의 데이터 분류: 백업 → 맨 끝에 기록 지우기 @param {DataActions} actions @param {HTMLElement} status */
const dataSections = (actions, status) => [backupSection(actions, status), resetSection(actions, status)];

/**
 * 기록: 읽기만 한다. 백업·지우기는 설정의 데이터 분류에 있고, 발의 "데이터 관리"가 그리로 데려간다
 * @param {HTMLDialogElement} dialog
 * @param {AchievementContext} ctx 기록과 해법 연습 진행
 * @param {() => void} onData
 */
export const openRecords = (dialog, ctx, onData) => {
  const manage = button({
    id: "records-data",
    label: "데이터 관리",
    onClick: () => {
      dialog.close();
      onData();
    },
  });
  fillDialog(dialog, {
    title: "기록",
    body: el("div", {}, recordsBody(ctx)),
    notice: notice(),
    actions: [manage],
    closeId: "records-close",
  });
  openModal(dialog);
};

/**
 * 조작법: 지금 키 배치를 그대로 보인다. "키 바꾸기"는 설정의 조작 분류로.
 * @param {HTMLDialogElement} dialog
 * @param {import("../input/keymap.js").Keymap} keymap
 * @param {() => void} onEditKeys
 */
export const openHelp = (dialog, keymap, onEditKeys) => {
  const body = el(
    "div",
    {},
    el(
      "section",
      { class: "field-section" },
      el("p", {
        class: "field-help",
        text: "가로줄·세로줄·굵은 선으로 나뉜 상자마다 1부터 9까지 한 번씩 들어가도록 빈칸을 채웁니다. 칸을 고르고 키보드나 숫자 패드로 넣으세요. 후보는 메모 모드로 칸 안에 작게 적어 둘 수 있습니다. 메모 모드에서는 숫자 키가 메모를 켜고 끄고, 지우기는 빈칸의 후보 메모만 지웁니다. 마우스나 터치로 버튼을 누른 뒤에도 Space 같은 게임 키는 그대로 듣습니다. Shift+숫자는 이번 한 번만 반대 모드로 넣습니다. 여러 칸에 칠한 색도 한 번에 되돌리거나 다시 할 수 있습니다. Shift+클릭·드래그, 행·열·상자·전체 선택(R·C·B·Ctrl+A), 또는 터치 다중 선택 모드로 여러 칸을 고르면 후보 메모와 지우기를 한 번에 적용합니다. 메모는 추가할 수 있는 칸에 먼저 넣고, 더 넣을 수 없으면 보이는 메모를 뺍니다. 여러 칸을 고르면 도구 아래 줄에 행·열·상자·전체·메모 빼기가 나와요. 메모 빼기나 Shift+숫자로 일부 칸에만 있는 후보를 뺄 수 있어요. 보기를 켜면 숫자를 눌러 그 숫자가 놓인 칸을 강조하고, 후보로 바꾸면 그 후보가 있는 칸을 강조해요. 후보가 2개나 3개인 칸만 볼 수도 있어요. 후보 채우기는 풀이 도구에 있어요. 가설을 켜고 넣은 숫자와 메모는 색이 달라지고, 버리기를 누르면 켠 때로 돌아가요. 다음 숫자는 숫자 확정에 이르는 근거를, 다음 한 수는 지금 쓸 해법 하나를 찾아요. 한 수는 후보를 지우는 것일 수도 있어요. 힌트는 열면 사용 횟수에 들어가고, 적용하면 판이 바뀝니다. 풀이 중 오답 횟수는 실수 표시가 ‘정답과 다른 숫자’이거나 실수 제한이 있을 때만 숫자로 보이고, 그 밖에는 ‘완료 후’로 적혀요.",
      }),
      el(
        "div",
        { class: "keys", "aria-label": "키보드 조작" },
        ...keyGuideRows(keymap, { all: true }).map(([label, caps]) =>
          el("div", {}, el("span", { class: "keys-label", text: label }), ...caps)
        )
      )
    )
  );
  const edit = button({
    id: "help-edit-keys",
    label: "키 바꾸기",
    icon: "keyboard",
    onClick: () => {
      dialog.close();
      onEditKeys();
    },
  });
  fillDialog(dialog, { title: "조작법", body, notice: notice(), actions: [edit], closeId: "help-close" });
  openModal(dialog);
};
