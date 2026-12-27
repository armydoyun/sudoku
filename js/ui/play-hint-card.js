// 힌트 카드(AICO-04C C3): 카드 안 컨트롤(이전·다음·결과로·적용·자세히/요약·닫기, 장면 바, 결과만/근거 보기)과
// 카드의 자리(넓은 화면·좁은 화면·짧은 가로 화면의 도크 이동)·설명 칸 높이(장면 중 가장 긴 설명을 잰 cache)·장면 그리기·포커스 정리.
// 보이는 힌트는 읽기(shown)로만 받는다 — 바꾸는 명령·판 그림(overlay)·위치 짚기(peek)·안내 글·render는 부르는 쪽(js/ui/game.js)이 쥔다.
// 컨트롤을 누르면 on의 명령을 부른다(조건 검사는 부르는 쪽). 기존 hint-timeline·hint-scene을 그대로 쓴다.
import { button, iconButton } from "./components.js";
import { byId as $ } from "./dom.js";
import { createResultSwitch, renderExplanation, resultOnly } from "./hint-scene.js";
import { createTimeline } from "./hint-timeline.js";
import { atLastFrame, timelineGroups } from "./play-hint-frames.js";

/** @typedef {import("./play-hint.js").ShownHint} ShownHint */

const DOCK_MARGIN = 16;
const DOCK_GAP = 4;
const DOCK_WIDE_EXTRA = 80;

/**
 * @param {{
 *   shown: () => ShownHint | null,
 *   boardEl: HTMLElement,
 *   inputControls: HTMLElement,
 *   on: {
 *     back: () => void, forward: () => void, go: (frame: number) => void, apply: () => void,
 *     evidence: (show: boolean) => void, detail: () => void, close: () => void,
 *   },
 * }} o shown: 보이는 힌트(js/ui/play-hint.js) · boardEl: 판(크기가 바뀌면 다시 잰다, 판 안 포커스는 카드로) ·
 *   inputControls: 짧은 가로 화면에서 힌트 칸이 옮겨 갈 입력 영역 ·
 *   on: 이전 장면 · 다음(마지막이면 적용) · 장면으로(결과로 건너뛰기·장면 바) · 적용 · 근거 보기 · 자세히/요약 · 닫기
 */
export const createHintCard = ({ shown, boardEl, inputControls, on }) => {
  const hintCard = $("hint-card");
  const hintText = $("hint-text");
  const hintChip = $("hint-chip");
  const hintDots = $("hint-dots");
  const resumeBtn = $("resume");

  const prevBtn = iconButton({ icon: "arrow-left", label: "이전 장면", variant: "default", onClick: () => on.back() });
  const nextBtn = iconButton({
    icon: "arrow-right",
    label: "다음 장면",
    variant: "default",
    onClick: () => on.forward(),
  });
  // 결과로 건너뛰기: 중간 장면을 건너 마지막(결과) 장면을 보여 준다.
  const skipBtn = iconButton({
    icon: "skip-end",
    label: "결과로 건너뛰기",
    variant: "default",
    onClick: () => {
      const state = shown();
      if (state) on.go(state.frames.length - 1);
    },
  });
  const applyBtn = button({
    id: "hint-apply",
    label: "넣기",
    variant: "primary",
    size: "s",
    onClick: () => on.apply(),
  });
  $("hint-nav").append(prevBtn, nextBtn, skipBtn, applyBtn);
  // 장면 바: 다음 숫자 하나에 해법이 여러 단계 필요하면 머리 아래에 단계별 칸. 툴팁으로 위치를, 누르면 그 장면으로
  const timeline = createTimeline({ onJump: frame => on.go(frame) });
  $("hint-head").after(timeline.element);
  const comparison = createResultSwitch(show => on.evidence(show));
  $("hint-nav").before(comparison.element);
  const detailBtn = button({
    id: "hint-detail-toggle",
    label: "요약",
    size: "s",
    variant: "ghost",
    class: "hint-detail-toggle",
    onClick: () => on.detail(),
  });
  const detailBtnLabel = /** @type {HTMLElement} */ (detailBtn.querySelector(".btn-label"));
  hintDots.before(detailBtn);
  $("hint-head").append(iconButton({ icon: "close", label: "힌트 닫기", onClick: () => on.close() }));
  // 설명 카드 자리: 입력 영역 위에 겹쳐 둔다 — 넓은 화면은 오른쪽 칸의 키보드 안내 자리(#hint-dock),
  // 좁은 화면은 판 바로 아래(#hint-dock-pad, 숫자 현황과 패드 위), 짧은 가로 화면은 오른쪽 입력 영역.
  // 판을 가리지 않고, 장면이 바뀌어도 자리·크기가 그대로다.
  // 설명 칸 높이는 이 힌트의 장면 중 가장 긴 설명에 맞추고(빈 공간 없이), 화면 아래를 넘으면 설명만 스크롤한다.
  const stage = $("stage");
  const boardColumn = /** @type {HTMLElement} */ (boardEl.closest(".board-column"));
  const hud = /** @type {HTMLElement} */ (stage.querySelector(".hud"));
  const stripSlot = /** @type {HTMLElement} */ (stage.querySelector(".strip-slot"));
  const hintDocks = { wide: $("hint-dock"), narrow: $("hint-dock-pad") };
  const hintPanel = $("hint-panel");
  const playControls = $("play-controls");
  const candidateTools = $("candidate-tools");
  const narrow = matchMedia("(max-width: 680px)");
  const shortLandscape = matchMedia(
    "(pointer: coarse) and (min-width: 560px) and (max-height: 500px) and (orientation: landscape)"
  );
  const touch = matchMedia("(pointer: coarse)");
  /** 직전에 그린 힌트의 종류: "아직" 안내의 "다음 숫자"에서 넘어왔는지 */
  let drawnKind = "";
  /** 잰 결과: 어느 힌트(장면 목록)를 어느 폭에서 */
  let measured = { frames: /** @type {unknown} */ (null), width: 0, height: 0 };
  /** 이 힌트의 장면마다 설명을 보이지 않는 복제 칸에 그려 가장 높은 것을 잰다 */
  const measureHintText = (/** @type {ShownHint} */ state, /** @type {number} */ width) => {
    const probe = /** @type {HTMLElement} */ (hintText.cloneNode(false));
    probe.removeAttribute("id");
    probe.setAttribute("aria-hidden", "true");
    // overflow: hidden이어야 스크롤바 자리(scrollbar-gutter)가 실제 칸과 같게 잡힌다
    probe.style.cssText = `position:absolute;visibility:hidden;inset-inline-start:0;inline-size:${width}px;block-size:auto;overflow:hidden`;
    hintCard.append(probe);
    // 여러 단계 힌트는 "앞 단계에서 지워진 후보" 꼬리표가 붙을 수 있다
    const carried = state.hint.kind === "step" && state.hint.scenes.length > 1 ? new Map([[0, 1]]) : new Map();
    let height = 0;
    for (const { text, visual, examples } of state.frames) {
      renderExplanation(probe, text, visual, examples, carried);
      height = Math.max(height, probe.scrollHeight);
    }
    probe.remove();
    return Math.ceil(height);
  };
  /**
   * 화면 순서와 문서(Tab·읽기) 순서를 맞춘다. 짧은 가로 화면은 힌트 칸이 패드와 기본 조작 사이에 오고
   * 계기판이 숫자 현황 아래에 온다. 그 밖은 계기판이 판 위, 힌트 칸이 입력 영역 뒤(포커스는 따라간다).
   * 좁은 세로 터치 화면에서는 후보 도구가 숫자 현황 아래 대신 힌트 칸 뒤에 온다(빈 줄 없이 힌트가 올라온다)
   */
  const place = () => {
    const short = shortLandscape.matches;
    const toolsBelow = !short && narrow.matches && touch.matches;
    // 옮기는 요소(힌트 칸·후보 도구·카드가 든 좁은 도크) 안의 포커스는 옮긴 뒤에도 그 자리에 둔다
    const focused = /** @type {HTMLElement | null} */ (document.activeElement);
    const moved = [hintPanel, candidateTools, hintDocks.narrow];
    const moving = focused && moved.some(el => el.contains(focused)) ? focused : null;
    if (short && hintDocks.narrow.nextElementSibling !== inputControls) inputControls.before(hintDocks.narrow);
    if (!short && hintDocks.narrow.parentElement !== stripSlot) stripSlot.prepend(hintDocks.narrow);
    if (short && boardColumn.nextElementSibling !== hud) boardColumn.after(hud);
    if (!short && hud.nextElementSibling !== boardColumn) boardColumn.before(hud);
    const next = short ? playControls : hintDocks.wide;
    // 힌트 칸 뒤의 후보 도구는 건너뛰고 비교한다(그대로인 화면에서 매번 다시 옮기지 않게)
    const after = hintPanel.nextElementSibling;
    if ((after === candidateTools ? candidateTools.nextElementSibling : after) !== next) next.before(hintPanel);
    if (toolsBelow && hintPanel.nextElementSibling !== candidateTools) hintPanel.after(candidateTools);
    if (!toolsBelow && candidateTools.parentElement !== stripSlot) stripSlot.append(candidateTools);
    if (moving && document.activeElement !== moving) moving.focus({ preventScroll: true });
  };
  /** 카드를 화면에 맞는 도크로 옮기고, 보이는 힌트가 있으면 폭·설명 칸 높이를 맞춘다 */
  const layout = () => {
    place();
    const dock = narrow.matches || shortLandscape.matches ? hintDocks.narrow : hintDocks.wide;
    if (hintCard.parentElement !== dock) {
      timeline.reset();
      const focused = hintCard.contains(document.activeElement)
        ? /** @type {HTMLElement} */ (document.activeElement)
        : null;
      dock.append(hintCard);
      focused?.focus({ preventScroll: true });
    }
    const state = shown();
    // 좁은 세로 화면에서는 카드가 입력 영역 위에 뜨고 힌트 칸은 그 아래에 있다(짧은 가로는 카드가 힌트 칸까지 덮는 배치 그대로)
    const above = dock === hintDocks.narrow && !shortLandscape.matches;
    if (!state || hintCard.hidden) {
      hintPanel.classList.remove("is-invisible");
      return;
    }
    // 넓은 화면: 오른쪽 칸(240px) 바깥에 여유가 있으면 카드를 오른쪽으로 넓힌다(최대 320px) — 긴 설명의 스크롤을 줄인다
    if (dock === hintDocks.wide) {
      const base = dock.getBoundingClientRect();
      const spare = document.documentElement.clientWidth - base.right - DOCK_MARGIN;
      hintCard.style.inlineSize = `${Math.round(base.width + Math.max(0, Math.min(DOCK_WIDE_EXTRA, spare)))}px`;
    } else hintCard.style.removeProperty("inline-size");
    const width = hintText.offsetWidth;
    if (measured.frames !== state.frames || measured.width !== width)
      measured = { frames: state.frames, width, height: measureHintText(state, width) };
    const line = parseFloat(getComputedStyle(hintText).lineHeight) || 20;
    hintText.style.blockSize = `${Math.max(line * 2, measured.height)}px`;
    // 문서 좌표: (스크롤 0일 때) 화면 아래와 판 열 아래 중 더 아래까지. 넘치면 설명 칸만 줄인다(최소 세 줄)
    const panelTop = hintPanel.getBoundingClientRect().top + scrollY;
    const room =
      dock === hintDocks.narrow && touch.matches
        ? innerHeight + scrollY - DOCK_MARGIN
        : Math.max(innerHeight - DOCK_MARGIN, stage.getBoundingClientRect().bottom + scrollY);
    const limit = above ? Math.min(room, panelTop - DOCK_GAP) : room;
    const over = hintCard.getBoundingClientRect().bottom + scrollY - limit;
    if (over > 0) hintText.style.blockSize = `${Math.max(line * 3, measured.height - over)}px`;
    // 설명을 세 줄까지 줄여도 힌트 칸에 닿으면 그 칸을 잠시 비운다(카드 밑에 가린 버튼이 포커스를 받지 않게)
    hintPanel.classList.toggle("is-invisible", above && hintCard.getBoundingClientRect().bottom + scrollY > panelTop);
    timeline.checkLayout();
  };
  new ResizeObserver(layout).observe(boardEl);
  new ResizeObserver(layout).observe(hintCard);
  narrow.addEventListener("change", layout);
  shortLandscape.addEventListener("change", layout);
  touch.addEventListener("change", layout);
  addEventListener("resize", layout);
  layout();

  return {
    place,
    layout,
    /**
     * 카드 컨트롤의 켜짐·이름(render마다). 마지막 장면 전에는 적용을 끄고 그 이유를 툴팁·읽기로 알린다
     * @param {boolean} locked 일시정지·완료 @param {boolean} brief 지금 설명이 요약인가(설정 hintDetail)
     */
    renderNav: (locked, brief) => {
      const state = shown();
      const h = state?.hint;
      const last = state !== null && atLastFrame(state);
      hintCard.toggleAttribute("hidden", locked || !state);
      prevBtn.disabled = locked || !state || state.scene === 0;
      nextBtn.disabled = locked || !state || last;
      skipBtn.disabled = nextBtn.disabled;
      applyBtn.disabled = locked || !last;
      // 꺼진 이유를 알린다(마우스를 올리면 보이고, 화면 읽기에도 읽힌다)
      const canToggleDetail = Boolean(state && (state.hint.kind === "step" || state.hint.kind === "next"));
      detailBtn.classList.toggle("is-invisible", !canToggleDetail);
      detailBtn.inert = !canToggleDetail;
      detailBtn.disabled = locked || !canToggleDetail;
      detailBtnLabel.textContent = brief ? "자세히" : "요약";
      const detailTip = brief ? "자세히 설명으로 전환" : "요약 설명으로 전환";
      detailBtn.setAttribute("aria-label", detailTip);
      detailBtn.title = detailTip;
      const why = !locked && state && !last ? "마지막 장면에서 적용할 수 있어요" : "";
      applyBtn.title = why;
      if (why) applyBtn.setAttribute("aria-description", why);
      else applyBtn.removeAttribute("aria-description");
      const placement = h?.kind === "next" ? h.scene.step.placements[0] : undefined;
      const digit = h?.kind === "step" || h?.kind === "reveal" ? h.digit : placement?.[1];
      const label =
        h?.kind === "wait"
          ? "다음 숫자"
          : h?.kind === "mistake"
            ? "지우기"
            : h?.kind === "notes"
              ? h.cleared
                ? "메모 해제"
                : "고치기"
              : h?.kind === "reveal"
                ? "답 넣기"
                : !last
                  ? "적용"
                  : digit
                    ? `${digit} 넣기`
                    : "후보 지우기";
      /** @type {HTMLElement} */ (applyBtn.querySelector(".btn-label")).textContent = label;
    },
    /**
     * 지금 장면을 카드에 그린다: 머리(해법 이름)·설명(앞 단계 취소선 꼬리표)·결과만/근거 보기·장면 수·장면 바.
     * 단계적 공개 힌트는 마지막 장면 전에는 장면 바 설명을 가린다
     * @param {ShownHint} state
     * @param {number[] | undefined} notes 판에 보이는 메모(칸마다 비트)
     * @param {Map<number, number>} carried 앞 단계가 지운 후보(칸 → 숫자 비트)
     * @returns {import("../core/logic/step.js").Visual} 판에 그릴 그림(결과만이면 결과 그림)
     */
    show: (state, notes, carried) => {
      const { title, text, visual, examples } = state.frames[state.scene];
      const plain = resultOnly(visual);
      const drawn = !state.showEvidence && plain ? plain : visual;
      hintChip.textContent = title;
      // 꼬리표는 후보가 보이는 메모에 있거나 힌트 그림에 보이는 칸을 짚는다.
      const visibleCarried = new Map(
        [...carried].filter(([c, mask]) => ((notes?.[c] ?? 0) & mask) !== 0 || visual.cands.some(m => m.cell === c))
      );
      renderExplanation(hintText, text, drawn, examples, visibleCarried);
      comparison.render(Boolean(plain), state.showEvidence);
      // 이 힌트에 결과만/근거와 결과를 고를 장면이 하나도 없으면 자리도 두지 않는다(한 힌트 안에서는 그대로라 배치가 흔들리지 않는다)
      comparison.element.classList.toggle("is-collapsed", !state.frames.some(frame => resultOnly(frame.visual)));
      hintDots.textContent = state.frames.length > 1 ? `${state.scene + 1}/${state.frames.length}` : "";
      // 단계별 힌트: 결론 전에는 장면 바의 설명(툴팁·읽기)에 다음 장면의 칸·결과를 싣지 않는다
      timeline.render(timelineGroups(state), state.scene);
      return drawn;
    },
    /**
     * 장면을 그리고 render한 뒤: 설명을 맨 위로, 꺼진 버튼에 있던 포커스는 다음·적용으로,
     * 판·계속하기·(짧은 가로 화면) 입력 영역의 힌트 칸에 있던 포커스는 카드로
     * @param {Element | null} focused 그리기 직전(render 전)의 포커스
     */
    settle: focused => {
      hintText.scrollTop = 0;
      const kind = shown()?.hint.kind ?? "";
      // "아직" 안내의 "다음 숫자"를 누른 뒤에는 같은 버튼이 꺼질 수 있다
      if (focused === applyBtn && drawnKind === "wait" && applyBtn.disabled) nextBtn.focus({ preventScroll: true });
      drawnKind = kind;
      if ((focused === nextBtn || focused === skipBtn) && nextBtn.disabled) applyBtn.focus({ preventScroll: true });
      if (focused === prevBtn && prevBtn.disabled) nextBtn.focus({ preventScroll: true });
      if (
        boardEl.contains(focused) ||
        focused === resumeBtn ||
        (inputControls.contains(focused) && hintPanel.contains(focused))
      )
        (nextBtn.disabled ? applyBtn : nextBtn).focus({ preventScroll: true });
    },
    /** 좁은 화면에서 카드 컨트롤이 화면 밖이면 보이게 굴린다(힌트를 처음 열 때) */
    reveal: () => {
      if (hintCard.parentElement !== hintDocks.narrow) return;
      const hintNav = $("hint-nav");
      const bounds = hintNav.getBoundingClientRect();
      if (bounds.top < 0 || bounds.bottom > innerHeight) {
        (hintCard.offsetHeight <= innerHeight ? hintCard : hintNav).scrollIntoView({ block: "nearest" });
      }
    },
    /** 힌트를 닫을 때: 장면 바를 처음으로, 카드를 감춘다 */
    clear: () => {
      timeline.reset();
      hintCard.setAttribute("hidden", "");
    },
    /** @param {Node | null} node 카드 안인가(적용 뒤 포커스를 판으로 옮길지) */
    contains: node => hintCard.contains(node),
  };
};

/** @typedef {ReturnType<typeof createHintCard>} HintCard */
