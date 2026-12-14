// 대화상자: 설정(일반 · 키 설정) · 기록 · 조작법. 모양은 fillDialog(머리·몸통·발) 하나로 같다.
import { button, confirmButton, dropdown, fileButton, segmented, setSegmented, tabBar, toggle } from "./components.js";
import { el, fieldRow, focusKey, restoreFocus } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { ACTIONS, DEFAULT_KEYMAP, SLOTS, assignKey, clearKey, keyLabel } from "../input/keymap.js";
import { keycap, keyGuideRows } from "./keycap.js";
import { formatTime } from "../core/time.js";
import { averageTime } from "../core/records.js";
import { achievementProgress } from "../core/achievements.js";
import { backupProblem } from "../core/backup.js";
import { icon } from "./icons.js";
import { applyPreset, mistakeAdvice, presetOf } from "../app/settings.js";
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

/** 설정 대화상자 탭 */
const SETTINGS_TABS = /** @type {const} */ ([
  ["general", "일반"],
  ["keys", "키 설정"],
]);

/**
 * 설정 대화상자: [일반 | 키 설정] 탭. 키 설정은 tetri-sharp처럼 칸을 누르고 원하는 키를 누른다.
 * 키를 기다리는 동안의 입력은 캡처 단계에서 먼저 받아 게임 키 처리로 넘어가지 않게 한다 → 한 번만 붙인다(mount).
 * @param {HTMLDialogElement} dialog
 * @param {{ getSettings: () => Settings, onChange: (next: Settings) => void }} o
 */
export const mountSettings = (dialog, { getSettings, onChange }) => {
  /** @type {"general" | "keys"} */
  let tab = "general";
  /** 키를 기다리는 칸 */
  let capture = /** @type {null | { action: ActionId, slot: number }} */ (null);
  const status = notice();

  /** @param {Partial<Settings>} patch */
  const set = patch => onChange({ ...getSettings(), ...patch });

  const generalSection = () => {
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
    const mistakes = dropdown({
      id: "set-mistakes",
      label: "실수 표시",
      options: [
        { value: "conflicts", label: "겹치는 숫자", hint: "같은 줄·칸·상자에 같은 숫자가 있으면" },
        { value: "wrong", label: "정답과 다른 숫자", hint: "정답과 다르면 바로" },
        { value: "off", label: "표시 안 함", hint: "칸을 붉게 표시하지 않아요" },
      ],
      value: current.mistakes,
      onChange: v => {
        set({ mistakes: v });
        render();
      },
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
        set({ mistakeLimit: /** @type {Settings["mistakeLimit"]} */ (Number(v)) });
        render();
      },
    });
    const showMistakes = toggle({
      id: "set-show-mistakes",
      checked: current.showMistakes,
      onChange: on => {
        set({ showMistakes: on });
        render();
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
    const same = toggle({
      id: "set-same",
      checked: current.highlightSame,
      onChange: on => set({ highlightSame: on }),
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
    const digitFirst = toggle({
      id: "set-digit-first",
      checked: current.inputOrder === "digit",
      onChange: on => set({ inputOrder: on ? "digit" : "cell" }),
    });
    const autoClear = toggle({
      id: "set-autoclear",
      checked: current.autoClearNotes,
      onChange: on => set({ autoClearNotes: on }),
    });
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
    const hintStaged = toggle({
      id: "set-hint-staged",
      checked: current.hintStaged,
      onChange: on => set({ hintStaged: on }),
    });
    const editAdvance = toggle({
      id: "set-edit-advance",
      checked: current.editAdvance,
      onChange: on => set({ editAdvance: on }),
    });
    const timer = toggle({
      id: "set-timer",
      checked: current.showTimer,
      onChange: on => set({ showTimer: on }),
    });
    return el(
      "section",
      { class: "field-section" },
      fieldRow({ id: "set-scheme", label: "화면 색", hint: "시스템은 기기 설정을 따른다", control: scheme }),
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
        hint: "칸을 붉게 표시하는 기준이에요. 오답 횟수는 되돌려도 남아요.",
        control: mistakes,
      }),
      fieldRow({
        id: "set-mistake-limit",
        label: "실수 제한",
        hint: advice || limitHint,
        reserveHints: [
          limitHint,
          mistakeAdvice({ ...current, mistakes: "off", mistakeLimit: 3 }),
          mistakeAdvice({ ...current, mistakes: "conflicts", showMistakes: false, mistakeLimit: 3 }),
        ],
        control: limit,
      }),
      fieldRow({
        id: "set-show-mistakes",
        label: "오답 횟수 표시",
        hint: "판 위의 오답 횟수를 보여 줘요. 꺼도 기록을 위해 세요.",
        control: showMistakes,
      }),
      fieldRow({ id: "set-same", label: "같은 숫자 강조", hint: "고른 칸과 같은 숫자를 옅게 칠한다", control: same }),
      fieldRow({ id: "set-timer", label: "시간 표시", hint: "꺼도 기록은 남는다", control: timer }),
      fieldRow({
        id: "set-pad",
        label: "숫자 패드",
        hint: "자동은 마우스·키보드 기기에서 숨겨요. 칸을 오른쪽 클릭해 숫자판을 열 수 있어요.",
        control: pad,
      }),
      fieldRow({
        id: "set-digit-first",
        label: "숫자 우선 입력",
        hint: "숫자 키나 패드로 고른 뒤 빈칸을 눌러 적용해요. 같은 숫자나 Esc로 해제해요. 채운 칸은 고른 칸에 적용 버튼이나 Enter로 고쳐요.",
        control: digitFirst,
      }),
      fieldRow({
        id: "set-edit-advance",
        label: "직접 입력 자동 이동",
        hint: "직접 입력에서 숫자를 넣으면 다음 칸으로 가요. 마지막 칸에서 멈추고, 지우기·붙여넣기·되돌리기에서는 움직이지 않아요.",
        control: editAdvance,
      }),
      fieldRow({
        id: "set-autoclear",
        label: "메모 자동 정리",
        hint: "같은 줄·칸·상자에 놓인 숫자는 메모에서 가린다. 지우지 않으므로 숫자를 지우면 다시 보인다",
        control: autoClear,
      }),
      fieldRow({
        id: "set-hint-detail",
        label: "힌트 설명",
        hint: "자세히는 근거를 단계별로, 요약은 핵심 규칙과 결론을 보여 줘요",
        control: hintDetail,
      }),
      fieldRow({
        id: "set-hint-staged",
        label: "단계별 힌트",
        hint: "해법 이름, 살펴볼 곳, 근거, 결론 순서로 한 단계씩만 보여 줘요. 결론은 마지막 장면에서만 나와요",
        control: hintStaged,
      })
    );
  };

  /** 키 배치 표: [동작 | 기본 키 | 보조 키]. 칸(.key-slot, 특수 버튼)을 누르면 키를 기다린다 */
  const keysSection = () => {
    const { keymap } = getSettings();
    return el(
      "section",
      { class: "field-section" },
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

  const render = () => {
    const scroll = dialog.querySelector(".dialog-body")?.scrollTop ?? 0;
    const focused = dialog.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const tabs = tabBar({
      tabs: SETTINGS_TABS,
      active: tab,
      onSelect: next => {
        tab = /** @type {"general" | "keys"} */ (next);
        capture = null;
        status.textContent = "";
        render();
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
    const body = el("div", {}, tab === "keys" ? keysSection() : generalSection());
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
    /** @param {"general" | "keys"} [startTab] */
    open(startTab) {
      capture = null;
      status.textContent = "";
      if (startTab) tab = startTab;
      render();
      openModal(dialog);
    },
  };
};

/**
 * 업적 목록: 줄마다 [아이콘(얻음 체크 · 아직 자물쇠) | 이름·설명 | 진행 n/m]
 * @param {AchievementContext} ctx
 */
const achievementList = ctx =>
  el(
    "ul",
    { class: "achievement-list", "aria-label": "업적" },
    ...achievementProgress(ctx).map(a =>
      el(
        "li",
        { class: `achievement${a.done ? " is-done" : ""}`, "data-achievement": a.id },
        icon(a.done ? "check" : "lock"),
        el("span", { class: "achievement-text" }, el("strong", { text: a.name }), el("small", { text: a.desc })),
        el("span", { class: "achievement-progress num", text: a.done ? "완료" : `${a.value}/${a.goal}` })
      )
    )
  );

/**
 * 기록: 요약(연속 완료·힌트 없이·완벽한 판·오늘의 퍼즐·업적) + 난이도마다 카드 [이름 · 완료 n회 / 최고 | 힌트 없이 | 평균] + 업적 목록.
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
      statGrid("record-stats", [
        ["최고", time(r?.best ?? null), "best"],
        ["힌트 없이", time(r?.cleanBest ?? null), "clean-best"],
        ["평균", time(averageTime(r)), "average"],
      ])
    );
  });
  return el(
    "section",
    { class: "field-section records" },
    summary,
    el("div", { class: "record-levels" }, ...levels),
    el("p", {
      class: "field-help",
      text: "같은 퍼즐을 다시 풀어 끝내도 완료 횟수와 연속 완료에 들어가요. 오늘의 퍼즐은 그날 한 번만 연속 일수에 더하고 더 빠른 시간만 남겨요. 직접 입력과 해법 연습은 집계에 넣지 않아요. 값·메모를 손댄 판을 지우거나 처음부터 다시 풀거나 실수 제한에 걸리면 연속 완료가 끊겨요. 완료한 퍼즐 이력을 지워도 기록과 업적은 그대로예요.",
    }),
    el("h3", { class: "records-subtitle", text: "업적" }),
    achievementList(ctx)
  );
};

/**
 * @typedef {{
 *   onExport: () => Promise<import("../app/backup.js").BackupDownload>,
 *   onCheck: (text: string) => import("../core/backup.js").BackupCheck,
 *   onRestore: (data: Record<string, unknown>) => Promise<boolean>,
 *   onSwitch?: () => void,
 * }} BackupActions
 *   onExport: 백업 파일을 내려받는다 · onCheck: 고른 파일을 읽어 본다 · onRestore: 그 백업으로 바꾼다(성공하면 다시 연다) ·
 *   onSwitch: 저장 방식 전환 안내를 연다(전환 조건을 갖춘 시험 조립에서만 있다. 없으면 명령을 내지 않는다)
 */

/**
 * 백업 칸: 파일로 내보내기 · 파일에서 가져오기 → 무엇이 들었는지 보이고 → 두 번 눌러 바꾸기
 * @param {BackupActions} actions @param {HTMLElement} status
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
      text: "설정·기록·진행 중인 판·해법 연습 진행을 파일 하나로 내보내요. 브라우저 데이터를 지우거나 기기를 바꿀 때 이 파일로 되살릴 수 있어요. 가져오면 지금 기록은 백업의 것으로 바뀌어요.",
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
 * @param {HTMLDialogElement} dialog
 * @param {AchievementContext} ctx 기록과 해법 연습 진행
 * @param {() => Promise<AchievementContext | null>} onReset 지운 뒤의 상태를 돌려준다(저장하지 못하면 null)
 * @param {BackupActions} backup
 */
export const openRecords = (dialog, ctx, onReset, backup) => {
  const status = notice();
  const body = el("div", {}, recordsBody(ctx), backupSection(backup, status));
  const reset = confirmButton({
    id: "records-reset",
    label: "기록 지우기",
    confirmLabel: "정말 지우기",
    onConfirm: async () => {
      const next = await onReset();
      if (next) body.firstElementChild?.replaceWith(recordsBody(next));
      status.textContent = next ? "기록을 지웠어요." : "기록을 지우지 못했어요. 저장 공간을 확인해 주세요.";
    },
  });
  fillDialog(dialog, {
    title: "기록",
    body,
    notice: status,
    actions: [reset],
    closeId: "records-close",
  });
  openModal(dialog);
};

/**
 * 조작법: 지금 키 배치를 그대로 보인다. "키 바꾸기"는 설정의 키 설정 탭으로.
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
        text: "가로줄·세로줄·굵은 선으로 나뉜 상자마다 1부터 9까지 한 번씩 들어가도록 빈칸을 채웁니다. 칸을 고르고 키보드나 숫자 패드로 넣으세요. 후보는 메모 모드로 칸 안에 작게 적어 둘 수 있습니다. 메모 모드에서는 숫자 키가 메모를 켜고 끄고, 지우기는 빈칸의 후보 메모만 지웁니다. Shift+숫자는 이번 한 번만 반대 모드로 넣습니다. 여러 칸에 칠한 색도 한 번에 되돌리거나 다시 할 수 있습니다. Shift+클릭·드래그, 행·열·상자·전체 선택(R·C·B·Ctrl+A), 또는 터치 다중 선택 모드로 여러 칸을 고르면 후보 메모와 지우기를 한 번에 적용합니다. 메모는 추가할 수 있는 칸에 먼저 넣고, 더 넣을 수 없으면 보이는 메모를 뺍니다. 메모 빼기나 Shift+숫자로 일부 칸에만 있는 후보를 뺄 수 있어요. 다음 숫자는 숫자 확정에 이르는 근거를, 다음 한 수는 지금 쓸 해법 하나를 찾아요. 한 수는 후보를 지우는 것일 수도 있어요. 힌트는 열면 사용 횟수에 들어가고, 적용하면 판이 바뀝니다.",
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
