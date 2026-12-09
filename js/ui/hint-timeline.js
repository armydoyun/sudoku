// 힌트 장면 바: 장면이 많은 힌트(다음 숫자 하나에 여러 해법이 필요한 경우)를 단계별 칸으로 보여 주고 바로 옮겨 간다.
// 칸 하나 = 해법 한 단계(폭은 그 단계의 장면 수에 비례). 마우스를 올리면 툴팁으로 그 자리의 단계·해법·하는 일·장면 번호를,
// 누르거나 끌면 그 장면으로. 키보드: ←/→ 장면 하나, ↑/↓(PageUp/PageDown) 단계 하나, Home/End 처음·끝.
// 버튼·입력이 아닌 그림 막대이고(role="slider"), 크기·색은 css/play-hint.css .hint-timeline.
import { el } from "./dom.js";

// 여백과 테두리를 뺀 뒤에도 글자를 읽을 폭이 필요하다.
const MIN_TIP_WIDTH = 32;

/** @typedef {{ title: string, detail: string, start: number, count: number, scene?: number }} TimelineGroup 장면 start부터 count개(scene: 해법 단계 번호, 시작 칸은 없음) */

/**
 * @param {{ onJump: (frame: number) => void }} o
 */
export const createTimeline = ({ onJump }) => {
  const track = el("div", { class: "timeline-track" });
  const tipTitle = el("strong", {});
  const tipDetail = el("span", {});
  const tipFrame = el("span", { class: "num" });
  const tip = el(
    "div",
    { class: "timeline-tip", role: "tooltip", id: "hint-timeline-tip" },
    tipTitle,
    tipDetail,
    tipFrame
  );
  const element = el(
    "div",
    {
      class: "hint-timeline is-invisible",
      role: "slider",
      tabIndex: 0,
      "aria-label": "힌트 장면",
      "aria-valuemin": "1",
      "aria-describedby": "hint-timeline-tip",
    },
    track,
    tip
  );

  /** @type {TimelineGroup[]} */
  let groups = [];
  let total = 0;
  let current = 0;
  /** 누른 채 끄는 중인 포인터 */
  let dragging = -1;

  const groupOf = (/** @type {number} */ frame) => groups.find(g => frame >= g.start && frame < g.start + g.count);

  const layout = () => {
    const { left, top } = element.getBoundingClientRect();
    return [left, top, element.clientWidth, document.documentElement.clientWidth, innerHeight];
  };
  /** @type {number[] | null} */
  let tipLayout = null;
  const hideTip = () => {
    if (!tipLayout) return;
    tipLayout = null;
    element.classList.remove("is-tip");
    tip.style.removeProperty("left");
    tip.style.removeProperty("max-inline-size");
  };

  /** 툴팁을 frame 자리에 띄운다(x: 막대 안 가로 위치) */
  const showTip = (/** @type {number} */ frame, /** @type {number} */ x) => {
    const g = groupOf(frame);
    if (!g || element.inert) return hideTip();
    const bounds = layout();
    const [left, , width, viewportWidth] = bounds;
    const origin = left + element.clientLeft;
    const start = Math.max(0, origin);
    const end = Math.min(viewportWidth, origin + width);
    const available = end - start;
    if (available < MIN_TIP_WIDTH) return hideTip();

    const k = groups.indexOf(g);
    tipTitle.textContent = groups.length > 1 ? `${k + 1}/${groups.length}단계 · ${g.title}` : g.title;
    tipDetail.textContent = g.detail;
    tipFrame.textContent = `장면 ${frame + 1}/${total}`;
    tip.style.maxInlineSize = `${available}px`;
    tipLayout = bounds;
    element.classList.add("is-tip");
    // 표시한 뒤 같은 호출 안에서 실제 폭을 재고, 보이는 막대 안으로 당긴다.
    const measured = tip.getBoundingClientRect().width;
    if (measured <= 0 || measured > available) return hideTip();
    const half = measured / 2;
    const center = Math.max(start + half, Math.min(end - half, left + x));
    tip.style.left = `${center - origin}px`;
  };

  const releaseDrag = () => {
    const pointer = dragging;
    dragging = -1;
    if (pointer !== -1 && element.hasPointerCapture(pointer)) element.releasePointerCapture(pointer);
  };
  const reset = () => {
    releaseDrag();
    hideTip();
  };

  /** 막대 안 가로 위치 → 장면(칸마다 장면을 고르게 나눈다) */
  const frameAt = (/** @type {number} */ clientX) => {
    const segs = /** @type {HTMLElement[]} */ ([...track.children]);
    for (const [i, seg] of segs.entries()) {
      const r = seg.getBoundingClientRect();
      const last = i === segs.length - 1;
      if (clientX < r.right || last) {
        const g = groups[i];
        const t = r.width > 0 ? Math.max(0, Math.min(0.999, (clientX - r.left) / r.width)) : 0;
        return g.start + Math.floor(t * g.count);
      }
      // 칸 사이 틈은 오른쪽 칸의 처음으로
      const next = segs[i + 1].getBoundingClientRect();
      if (clientX < next.left) return groups[i + 1].start;
    }
    return 0;
  };
  /** 장면 → 막대 안 가로 위치(그 장면 칸의 가운데) */
  const xOf = (/** @type {number} */ frame) => {
    const g = groupOf(frame);
    if (!g) return 0;
    const seg = /** @type {HTMLElement} */ (track.children[groups.indexOf(g)]);
    const box = element.getBoundingClientRect();
    const r = seg.getBoundingClientRect();
    return r.left - box.left + ((frame - g.start + 0.5) / g.count) * r.width;
  };

  const jump = (/** @type {number} */ frame) => {
    const f = Math.max(0, Math.min(total - 1, frame));
    if (f === current) return false;
    onJump(f);
    return true;
  };

  element.addEventListener("pointermove", e => {
    if (!total) return;
    const frame = frameAt(e.clientX);
    if (dragging === e.pointerId) jump(frame);
    showTip(frame, e.clientX - element.getBoundingClientRect().left);
  });
  element.addEventListener("pointerdown", e => {
    if (!total || e.button !== 0) return;
    e.preventDefault();
    dragging = e.pointerId;
    element.setPointerCapture(e.pointerId);
    element.focus({ preventScroll: true });
    const frame = frameAt(e.clientX);
    jump(frame);
    showTip(frame, e.clientX - element.getBoundingClientRect().left);
  });
  element.addEventListener("pointerup", e => {
    if (dragging !== e.pointerId) return;
    releaseDrag();
    // 터치는 떼면 툴팁도 닫는다(마우스는 올려 둔 동안 남는다)
    if (e.pointerType !== "mouse") hideTip();
  });
  const cancelDrag = (/** @type {PointerEvent} */ e) => {
    if (dragging === e.pointerId) reset();
  };
  element.addEventListener("pointercancel", cancelDrag);
  element.addEventListener("lostpointercapture", cancelDrag);
  element.addEventListener("pointerleave", e => {
    if (dragging !== e.pointerId) hideTip();
  });
  element.addEventListener("blur", hideTip);
  element.addEventListener("keydown", e => {
    if (!total || e.isComposing) return;
    const g = groupOf(current);
    const k = g ? groups.indexOf(g) : 0;
    /** @type {number | undefined} */
    let to;
    if (e.key === "ArrowLeft") to = current - 1;
    else if (e.key === "ArrowRight") to = current + 1;
    else if (e.key === "ArrowUp" || e.key === "PageUp")
      to = g && current > g.start ? g.start : (groups[k - 1]?.start ?? 0);
    else if (e.key === "ArrowDown" || e.key === "PageDown") to = groups[k + 1]?.start ?? total - 1;
    else if (e.key === "Home") to = 0;
    else if (e.key === "End") to = total - 1;
    else return;
    // 방향키는 게임 키(칸 옮기기)이기도 하다 → 여기서 끝낸다
    e.preventDefault();
    e.stopPropagation();
    if (e.repeat) return;
    if (!jump(to)) showTip(current, xOf(current));
  });

  return {
    element,
    reset,
    checkLayout() {
      if (tipLayout && layout().some((value, i) => value !== tipLayout?.[i])) hideTip();
    },
    /**
     * @param {TimelineGroup[]} nextGroups 단계가 둘 이상일 때만 보인다(하나면 자리만 남긴다)
     * @param {number} frame 지금 장면
     */
    render(nextGroups, frame) {
      const groupsChanged = nextGroups !== groups;
      if (groupsChanged) {
        reset();
        groups = nextGroups;
        total = groups.reduce((n, g) => n + g.count, 0);
        track.replaceChildren(
          ...groups.map(g => {
            const seg = el("span", { class: "timeline-seg" }, el("span", { class: "timeline-fill" }));
            seg.style.flexGrow = String(g.count);
            return seg;
          })
        );
      }
      // 단계가 많아 칸(최소 4px + 틈 2px)이 막대에 다 들어가지 않으면 틈 없이 이어 붙인다(막대가 카드 밖으로 나가지 않게)
      element.classList.toggle("is-dense", groups.length * 6 > (track.clientWidth || 240));
      current = frame;
      const visible = groups.length > 1 || total >= 6;
      if (!visible) reset();
      element.classList.toggle("is-invisible", !visible);
      element.inert = !visible;
      groups.forEach((g, i) => {
        const seg = /** @type {HTMLElement} */ (track.children[i]);
        const done = Math.max(0, Math.min(g.count, frame - g.start + 1));
        seg.classList.toggle("is-current", done > 0 && done <= g.count && frame < g.start + g.count);
        seg.classList.toggle("is-done", frame >= g.start + g.count);
        /** @type {HTMLElement} */ (seg.firstElementChild).style.width = `${(done / g.count) * 100}%`;
      });
      const g = groupOf(frame);
      element.setAttribute("aria-valuemax", String(Math.max(1, total)));
      element.setAttribute("aria-valuenow", String(frame + 1));
      element.setAttribute(
        "aria-valuetext",
        g
          ? `장면 ${frame + 1}/${total}, ${groups.length > 1 ? `${groups.indexOf(g) + 1}단계 ` : ""}${g.title}`
          : `장면 ${frame + 1}`
      );
      // 키보드로 옮기는 중이면 툴팁도 따라간다
      if (visible && !groupsChanged && element === document.activeElement && element.matches(":focus-visible"))
        showTip(frame, xOf(frame));
    },
  };
};
