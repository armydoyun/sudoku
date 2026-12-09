// 대화상자 틀: [머리(제목·닫기) | 몸통 | 발(알림 칸·버튼)]. 설정·규칙 편집 등 모든 대화상자가 같은 모양을 쓴다.
// 작은 DOM 도우미(el·byId…)는 ./dom.js, 버튼·선택·입력 같은 컴포넌트는 ./components.js에 있다.
// dom.js는 컴포넌트를 가져오지 않는다 — 대화상자 조립만 여기서 둘을 함께 쓴다.
import { button, iconButton } from "./components.js";
import { el } from "./dom.js";

/**
 * 대화상자 내용을 [머리(제목·닫기) | 몸통 | 발(알림 칸·버튼)]으로 채운다.
 * 알림 칸(.notice-slot)은 늘 두 줄 자리를 차지해 글이 생겨도 버튼이 움직이지 않는다.
 * @param {HTMLDialogElement} dialog
 * @param {{ title: string, body: HTMLElement, notice: HTMLElement, actions: HTMLElement[], closeId: string, tabs?: HTMLElement | null, closeLabel?: string, footClose?: boolean }} parts
 *   closeLabel: 아래 닫기 버튼 이름(묻는 창은 "취소")
 *   footClose: false면 아래 닫기 버튼을 두지 않는다(동작 버튼이 둘인 창 — 좁은 화면에서 세 버튼이 한 줄에 들어가지 않는다).
 *     그때는 위 닫기(×)가 closeId를 받는다. 닫는 방법(× · Esc)은 그대로다
 */
export const fillDialog = (
  dialog,
  { title, body, notice, actions, closeId, tabs = null, closeLabel, footClose = true }
) => {
  const close = iconButton({ icon: "close", label: "닫기", onClick: () => dialog.close() });
  if (!footClose) close.id = closeId;
  const done = footClose ? [button({ label: closeLabel ?? "닫기", id: closeId, onClick: () => dialog.close() })] : [];
  const heading = el("h2", { id: `${dialog.id}-heading`, class: "dialog-title", text: title });
  dialog.setAttribute("aria-labelledby", heading.id);
  body.classList.add("dialog-body");
  dialog.classList.toggle("dialog-tabbed", Boolean(tabs));
  // 같은 구역의 슬라이더는 값 칸 폭을 가장 긴 것에 맞춘다 → 막대 끝이 줄마다 나란하다
  for (const section of body.querySelectorAll(".field-section")) {
    /** @type {HTMLElement[]} */
    const outs = [...section.querySelectorAll(".range output[data-ch]")].map(o => /** @type {HTMLElement} */ (o));
    const widest = Math.max(0, ...outs.map(o => Number(o.dataset.ch)));
    for (const o of outs) o.style.minWidth = `${widest}ch`;
  }
  dialog.replaceChildren(
    el("header", { class: "dialog-head" }, heading, close),
    ...(tabs ? [el("div", { class: "dialog-tabs" }, tabs)] : []),
    body,
    el("footer", { class: "dialog-foot" }, notice, ...actions, ...done)
  );
};
