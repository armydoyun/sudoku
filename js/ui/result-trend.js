// 결과 "더 보기" 창의 최근 흐름: 같은 난이도 최근 판의 시간 막대(이번 판만 강조색)와 평균 가로선.
// 막대는 보는 그림일 뿐이고(aria-hidden), 같은 내용을 아래 글로도 적는다. 무엇을 보일지는 core/ledger.js recentTimes가 정한다
import { TREND_SIZE } from "../core/ledger.js";
import { formatTime } from "../core/time.js";
import { el } from "./dom.js";

/**
 * 평균선의 기준: 결과 패널의 한 줄과 같은 "이 판 전의 평균"이 먼저다. 그 평균이 아직 없으면(시간을 아는 앞선 판이 모자라면)
 * 그림에 있는 판들의 평균이고, 이름을 달리 적어 둘을 헷갈리지 않게 한다
 * @param {Array<{ elapsed: number }>} items @param {number | null} averageBefore
 */
export const trendBaseline = (items, averageBefore) =>
  averageBefore !== null
    ? { ms: averageBefore, label: "이전 평균" }
    : { ms: items.reduce((n, i) => n + i.elapsed, 0) / items.length, label: `최근 ${items.length}판 평균` };

/**
 * @param {{ items: Array<{ attemptId: string, elapsed: number }>, attemptId: string | null, averageBefore: number | null }} o
 *   items: 오래된 것부터 · attemptId: 이번 판
 */
export const trendChart = ({ items, attemptId, averageBefore }) => {
  const times = items.map(i => i.elapsed);
  const average = trendBaseline(items, averageBefore);
  // 막대는 0부터다(길이가 곧 시간). 평균선이 막대보다 높아도 그림 안에 든다
  const top = Math.max(...times, average.ms);
  const share = (/** @type {number} */ ms) => `${(ms / top) * 100}%`;
  const bars = items.map(({ attemptId: id, elapsed }) => {
    const bar = el("span", {
      class: `trend-bar${id === attemptId ? " is-now" : ""}`,
      title: `${id === attemptId ? "이번 판 " : ""}${formatTime(elapsed)}`,
    });
    bar.style.height = share(elapsed);
    return bar;
  });
  // 최신 판이 늘 오른쪽 끝에 오게 모자란 칸은 앞에 비워 둔다
  const empty = Array.from({ length: TREND_SIZE - items.length }, () => el("span", {}));
  const line = el("span", { class: "trend-average" });
  line.style.bottom = share(average.ms);
  const now = items.find(i => i.attemptId === attemptId);
  return el(
    "div",
    { id: "result-trend", class: "trend" },
    el("div", { class: "trend-plot", "aria-hidden": "true" }, ...empty, ...bars, line),
    el(
      "p",
      { class: "trend-keys" },
      el(
        "span",
        { class: "trend-key is-average" },
        `${average.label} `,
        el("span", { class: "num", text: formatTime(average.ms) })
      ),
      ...(now
        ? [
            el(
              "span",
              { class: "trend-key is-now" },
              "이번 판 ",
              el("span", { class: "num", text: formatTime(now.elapsed) })
            ),
          ]
        : [])
    ),
    el("p", {
      class: "trend-summary",
      text: `최근 ${items.length}판: 가장 빠름 ${formatTime(Math.min(...times))}, 가장 느림 ${formatTime(Math.max(...times))}`,
    })
  );
};
