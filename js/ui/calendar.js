// 오늘의 퍼즐 달력: 달마다 [일 월 화 수 목 금 토] 격자. 푼 날은 강조와 도장, 오늘은 테두리, 앞으로 올 날은 누를 수 없다.
// 머리에는 그 달의 도장 진행(12/20)이 있고, 채운 달은 배지("12월 완주")가 된다.
// 날짜를 누르면 그날의 판을 연다(지난 날짜도 그날 판 그대로 — 기록은 그날 것으로 남고, 연속 일수는 날짜 순서로만 잇는다).
import { button, iconButton } from "./components.js";
import { el, focusKey, restoreFocus } from "./dom.js";
import { icon as iconSvg } from "./icons.js";
import { fillDialog } from "./dialog-layout.js";
import { dailyLevel, monthBadgeLabel, monthDays, shiftMonth, weekdayOf } from "../core/daily.js";
import { MONTH_GOAL, dailyStreakOn, monthStamps } from "../core/records.js";
import { formatTime } from "../core/time.js";
import { levelName } from "./puzzle-names.js";

/** 지난 달은 이만큼까지 넘겨 볼 수 있다 */
export const CALENDAR_MONTHS_BACK = 12;
const WEEKDAYS = ["일", "월", "화", "수", "목", "금", "토"];

/** "2026-12" → "2026년 12월" */
const monthLabel = (/** @type {string} */ month) => {
  const [y, m] = month.split("-").map(Number);
  return `${y}년 ${m}월`;
};

/**
 * 그 달의 도장 진행 한 줄: [이번 달 | 막대 | 12/20]. 채운 달은 값 자리가 배지다.
 * 줄 높이는 어느 쪽이든 같아 달을 넘겨도 격자가 움직이지 않는다
 * @param {import("../core/records.js").Records} records @param {string} month @param {boolean} now 오늘이 있는 달인가
 */
const goalOf = (records, month, now) => {
  const { days, earned } = monthStamps(records, month);
  const fill = el("span", { class: "goal-bar-fill" });
  fill.style.setProperty("--progress", `${earned ? 100 : (days / MONTH_GOAL) * 100}%`);
  return el(
    "p",
    { class: "calendar-goal" },
    el("span", { text: now ? "이번 달" : `${Number(month.slice(5))}월` }),
    // 값은 옆의 글이 전한다
    el("span", { class: "goal-bar", "aria-hidden": "true" }, fill),
    earned
      ? el("span", { class: "badge" }, iconSvg("trophy"), el("span", { text: monthBadgeLabel(month) }))
      : el("span", { class: "calendar-goal-value num", text: `${days}/${MONTH_GOAL}` })
  );
};

/**
 * @typedef {{ today: string, records: import("../core/records.js").Records, playing: ReadonlySet<string> }} CalendarState
 *   playing: 푸는 중인 날짜들(현재 칸과 보관함의 오늘의 퍼즐 — 다 푼 날을 다시 푸는 중이어도)
 */

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ state: () => CalendarState, onPick: (key: string) => void }} o
 *   state: 그릴 때마다 읽는다(자정이 지나거나 다른 탭이 바꾸면 refresh로 다시 그린다)
 * @returns {{ refresh: () => void }} 열려 있는 동안 지금 상태로 다시 그린다(보던 달은 그대로, 넘어간 오늘은 새로)
 */
export const openCalendar = (dialog, { state, onPick }) => {
  let { today, records, playing } = state();
  let current = today.slice(0, 7);
  let oldest = shiftMonth(current, -CALENDAR_MONTHS_BACK);
  let month = current;
  const status = el("p", { class: "notice-slot", role: "status" });

  const render = () => {
    const focused = dialog.contains(document.activeElement) ? focusKey(document.activeElement) : null;
    const days = monthDays(month);
    const done = days.filter(key => records.daily.done[key]).length;
    const prev = iconButton({
      id: "calendar-prev",
      icon: "arrow-left",
      label: "이전 달",
      variant: "default",
      disabled: month <= oldest,
      onClick: () => {
        month = shiftMonth(month, -1);
        render();
      },
    });
    const next = iconButton({
      id: "calendar-next",
      icon: "arrow-right",
      label: "다음 달",
      variant: "default",
      disabled: month >= current,
      onClick: () => {
        month = shiftMonth(month, 1);
        render();
      },
    });
    const blanks = Array.from({ length: weekdayOf(days[0]) }, () =>
      el("span", { class: "calendar-blank", "aria-hidden": "true" })
    );
    const cells = days.map(key => {
      const ms = records.daily.done[key];
      const day = Number(key.slice(8));
      const level = levelName(dailyLevel(key));
      const busy = playing.has(key);
      const label = ms
        ? `완료 ${formatTime(ms)}${busy ? " · 다시 푸는 중" : ""}`
        : busy
          ? "푸는 중"
          : key > today
            ? "아직"
            : "안 풂";
      const name = `${Number(key.slice(5, 7))}월 ${day}일 · ${level} · ${label}`;
      const cell = button({
        label: String(day),
        size: "s",
        class: "cal-day",
        "data-date": key,
        "data-done": ms ? "1" : undefined,
        "data-today": key === today ? "1" : undefined,
        "data-playing": busy ? "1" : undefined,
        "aria-label": name,
        title: name,
        disabled: key > today,
        onClick: () => {
          dialog.close();
          onPick(key);
        },
      });
      // 도장은 이름 안에 넣되 칸 모서리에 띄운다 → 칸 크기와 날짜 숫자의 자리는 그대로다
      if (ms)
        cell
          .querySelector(".btn-label")
          ?.append(el("span", { class: "cal-stamp", "aria-hidden": "true" }, iconSvg("stamp")));
      return cell;
    });
    const body = el(
      "div",
      {},
      el(
        "section",
        { class: "field-section calendar" },
        el(
          "div",
          { class: "calendar-nav" },
          prev,
          el("strong", { class: "calendar-month", text: monthLabel(month) }),
          next
        ),
        goalOf(records, month, month === current),
        el(
          "div",
          { class: "calendar-grid", role: "group", "aria-label": monthLabel(month) },
          ...WEEKDAYS.map(w => el("span", { class: "calendar-weekday", "aria-hidden": "true", text: w })),
          ...blanks,
          ...cells
        ),
        el("p", {
          class: "field-help",
          text: `요일마다 난이도가 오릅니다(일요일 입문 ~ 토요일 전문가, 토요일은 격주로 전문가+). 지난 날짜를 눌러 그날 판을 풀 수 있어요. 푼 날에는 도장이 찍히고, 한 달에 ${MONTH_GOAL}일을 채우면 그 달 완주 배지를 얻어요.`,
        })
      )
    );
    const streak = dailyStreakOn(records, today);
    status.textContent = `${monthLabel(month)} 완료 ${done}일` + (streak > 0 ? ` · 지금 연속 ${streak}일` : "");
    fillDialog(dialog, { title: "오늘의 퍼즐 달력", body, notice: status, actions: [], closeId: "calendar-close" });
    if (dialog.open) restoreFocus(dialog, focused);
  };

  render();
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  dialog.addEventListener("close", () => opener?.isConnected && opener.focus({ preventScroll: true }), { once: true });
  dialog.showModal();
  /** @type {HTMLElement | null} */ (dialog.querySelector(`.cal-day[data-date="${today}"]`))?.focus();
  return {
    refresh: () => {
      if (!dialog.open) return;
      const was = current;
      ({ today, records, playing } = state());
      current = today.slice(0, 7);
      oldest = shiftMonth(current, -CALENDAR_MONTHS_BACK);
      // 오늘이 있는 달을 보고 있었으면 새 오늘의 달로 따라간다
      if (month === was) month = current;
      render();
    },
  };
};
