// 풀이 화면의 탐색 상태(AICO-04B): 기준 셀·순서 있는 선택 집합·입력 모드·다중 선택 모드와 보이기만 하는 강조
// (숫자 우선의 입력 숫자, 메모 빼기, 숫자 보기, 후보 위치 보기, 색 고르기)의 단일 소유자.
// DOM·저장·힌트·판(Game)을 모른다. 바꾸는 길은 조작 단위 명령뿐이고, 밖에는 읽기 속성만 보인다(쓰기 속성 없음).
// 각 명령은 상태만 바꾼다 — 조건 검사(판·일시정지·완료·힌트)·render·안내·포커스·저장 예약은 부르는 쪽(js/ui/game.js)이 쥔다.
// 끌기(drag)·숫자 우선 탭(digitTap) 같은 한 번의 제스처는 입력 수명이라 여기 두지 않는다.

/** @typedef {import("../core/game.js").PlayView} PlayView */
/** @typedef {PlayView["mode"]} InputMode */

/**
 * @param {{ eliminates: () => boolean, digitFirst: () => boolean }} o 읽기 조회 둘:
 *   eliminates — 지금 판이 후보 제거 연습인가(늘 메모 모드, 숫자 모드로 돌아가지 않는다) ·
 *   digitFirst — 숫자 우선 입력인가(편집 중이 아니고 설정이 숫자 우선). 입력 숫자를 저장할지 정한다
 */
export const createPlayView = ({ eliminates, digitFirst }) => {
  /** 기준 셀(head): 단일 선택에서는 고른 칸, 다중 선택에서는 마지막으로 조작한 칸. 없으면 -1 */
  let head = -1;
  /** 고른 칸들. 넣은 순서가 곧 조작 순서다(마지막이 가장 최근) @type {Set<number>} */
  let selection = new Set();
  /** @type {InputMode} 숫자·메모·색칠 */
  let mode = "value";
  /** 터치 다중 선택 모드: 켜면 칸을 탭하거나 끌어 여러 칸을 고른다 */
  let multi = false;
  /** 숫자 우선 입력에서 고른 숫자(0은 없음) */
  let activeDigit = 0;
  /** 메모 모드·여러 칸에서 고른 숫자를 메모에서 뺀다 */
  let removeNotes = false;
  /**
   * 숫자 보기로 강조한 숫자(0은 없음). 보이기만 하는 상태라 선택·입력·되돌리기 기록과 무관하고,
   * 강조할 칸은 그릴 때마다 판에서 다시 찾는다(넣거나 지우면 바로 따라간다)
   */
  let digitFocus = 0;
  /**
   * 보기 모드(버튼 "보기"): 켜면 숫자 패드의 숫자가 입력이 아니라 강조가 된다. 후보 위치 보기(candidateMask)가 켜져 있으면 늘 켜진 것으로 본다.
   * 저장하지 않는다 — 놓인 숫자 보기는 digitFocus, 후보 보기는 candidateMask가 저장된다
   */
  let viewing = false;
  /** @type {number | null} null이면 숫자 현황, 그 외에는 강조할 후보 비트(0은 켜 두었지만 고른 숫자가 없음) */
  let candidateMask = null;
  /** 후보 위치 보기에서 숫자를 누를 때마다 더하고 뺀다(Shift 없이도) */
  let multiCandidate = false;
  /** @type {0 | 2 | 3} 후보 위치 보기의 후보 개수 필터(0은 없음). 저장하지 않는다 */
  let candidateCount = 0;
  /** 색칠 모드의 색 견본 줄이 "그 색으로 칠한 칸 고르기"로 쓰인다 */
  let pickingColor = false;

  const colorMode = () => mode === "color";
  /** 색칠·메모를 끄면 돌아갈 모드: 후보 제거 연습은 늘 메모 */
  const baseMode = () => (eliminates() ? "note" : "value");

  /** 한 칸만 고른다(-1은 아무것도 고르지 않음) @param {number} i */
  const selectOnly = i => {
    head = i;
    selection = i >= 0 ? new Set([i]) : new Set();
  };
  /** 고른 칸에 더하고 기준 셀로 삼는다(이미 있으면 맨 끝으로 옮긴다) @param {number} i */
  const add = i => {
    selection.delete(i);
    selection.add(i);
    head = i;
  };
  /**
   * 고른 칸에서 뺀다. 마지막 한 칸은 빼지 않는다(false). 기준 셀을 뺐으면 남은 것 중 가장 최근 칸이 기준 셀
   * @param {number} i
   */
  const drop = i => {
    if (selection.size <= 1) return false;
    selection.delete(i);
    if (head === i) head = [...selection].at(-1) ?? -1;
    return true;
  };
  /**
   * 기준 셀을 맨 끝에 두고 group 전체를 고른다(조작 순서 유지). additive면 지금 고른 칸에 더한다
   * @param {Iterable<number>} group @param {number} at 기준 셀 @param {boolean} [additive]
   */
  const selectGroup = (group, at, additive = false) => {
    const next = additive ? new Set(selection) : new Set();
    for (const idx of group) next.add(idx);
    next.delete(at);
    next.add(at);
    selection = next;
    head = at;
  };

  /**
   * 힌트를 닫을 때·재개할 때: 저장한 기준 셀·선택(순서 그대로)으로 돌아간다. 힌트를 닫을 때 모드·강조는 힌트가 바꾸지 않으므로 그대로
   * @param {Pick<PlayView, "head" | "selection">} view
   */
  const restoreSelection = view => {
    selection = new Set(view.selection);
    head = view.head;
  };

  return Object.freeze({
    /** 기준 셀(-1은 없음) */
    get head() {
      return head;
    },
    /** 포커스·키보드 이동의 기준 칸: 기준 셀, 없으면 첫 칸(0) */
    get cursor() {
      return head < 0 ? 0 : head;
    },
    /**
     * 고른 칸(넣은 순서)의 복사본. 읽을 때마다 새 Set이라 밖에서 바꿔도 내부 선택·기준 셀은 그대로다.
     * 바꾸려면 아래 명령을 쓴다 @returns {ReadonlySet<number>}
     */
    get selection() {
      return new Set(selection);
    },
    get mode() {
      return mode;
    },
    get multi() {
      return multi;
    },
    get activeDigit() {
      return activeDigit;
    },
    get removeNotes() {
      return removeNotes;
    },
    get digitFocus() {
      return digitFocus;
    },
    /** 보기 모드(놓인 숫자 또는 후보)가 켜져 있는가 */
    get viewing() {
      return viewing || candidateMask !== null;
    },
    get candidateMask() {
      return candidateMask;
    },
    get multiCandidate() {
      return multiCandidate;
    },
    get candidateCount() {
      return candidateCount;
    },
    get pickingColor() {
      return pickingColor;
    },

    // ---- 선택 ----
    selectOnly,
    add,
    drop,
    /** 고른 칸이면 빼고(마지막 한 칸은 남긴다), 아니면 더한다 @param {number} i */
    toggle: i => {
      if (selection.has(i)) drop(i);
      else add(i);
    },
    /** 고른 칸 안이면 기준 셀만 옮기고(순서 그대로), 아니면 그 칸만 고른다 @param {number} i */
    headTo: i => {
      if (selection.has(i)) head = i;
      else selectOnly(i);
    },
    /** Shift+방향키: 기준 셀을 고른 칸에 넣어 두고 i로 넓힌다 @param {number} i */
    extendTo: i => {
      if (head >= 0 && !selection.has(head)) selection.add(head);
      add(i);
    },
    selectGroup,
    restoreSelection,
    /** 다중 선택 모드를 켜고 끈다. 끄면 기준 셀 하나만 남긴다(기준 셀이 없으면 선택 그대로) @param {boolean} on */
    setMulti: on => {
      multi = on;
      if (!on && head >= 0) selection = new Set([head]);
    },
    /** 다중 선택 해제: 모드를 끄고 기준 셀 하나만(없으면 아무것도) 고른다 */
    collapse: () => {
      multi = false;
      selectOnly(head);
    },
    /** 완료·실패: 다중 선택 모드를 끄고 아무 칸도 고르지 않는다(모드·강조는 그대로) */
    clearSelection: () => {
      multi = false;
      selectOnly(-1);
    },

    // ---- 입력 모드 ----
    /** 메모 모드를 켜고 끈다(색 고르기·메모 빼기는 끈다) @param {boolean} on */
    setNoteMode: on => {
      mode = on ? "note" : "value";
      pickingColor = false;
      removeNotes = false;
    },
    /** 색칠 모드를 켜고 끈다. 끄면 기본 모드(후보 제거 연습은 메모) @param {boolean} on */
    setColorMode: on => {
      mode = on ? "color" : baseMode();
      removeNotes = false;
      pickingColor = false;
    },
    toggleRemoveNotes: () => {
      removeNotes = !removeNotes;
    },
    /** 메모 빼기를 쓸 수 없게 되면 끈다(render가 판단한다) */
    dropRemoveNotes: () => {
      removeNotes = false;
    },
    /** 숫자 우선: 같은 숫자를 다시 고르면 해제 @param {number} d @returns {number} 지금 입력 숫자 */
    toggleActiveDigit: d => {
      activeDigit = activeDigit === d ? 0 : d;
      return activeDigit;
    },
    /** 입력 숫자 해제(Esc, 또는 숫자 우선이 아니게 됐거나 완료됐을 때 render가) */
    dropActiveDigit: () => {
      activeDigit = 0;
    },

    // ---- 강조 ----
    /** 숫자 보기를 켜고 끈다 @param {number} d @returns {number} 지금 강조 숫자 */
    toggleDigitFocus: d => {
      digitFocus = digitFocus === d ? 0 : d;
      return digitFocus;
    },
    /** 숫자 보기 끄기 @returns {number} 끄기 전 숫자 */
    clearDigitFocus: () => {
      const d = digitFocus;
      digitFocus = 0;
      return d;
    },
    /** 보기 모드를 켠다(후보 보기가 켜져 있지 않으면 놓인 숫자 보기) */
    openView: () => {
      viewing = true;
    },
    /** 보기 모드를 끈다: 놓인 숫자·후보 강조를 모두 푼다 */
    closeView: () => {
      viewing = false;
      digitFocus = 0;
      candidateMask = null;
      multiCandidate = false;
      candidateCount = 0;
    },
    /** 색칠 모드의 견본 줄: 칠하기 ↔ 그 색 칸 고르기 */
    togglePicking: () => {
      pickingColor = !pickingColor;
    },
    stopPicking: () => {
      pickingColor = false;
    },
    /**
     * 후보 위치 보기를 켜고 끈다. 켤 때만 처음 강조할 숫자를 묻는다(0이면 아무것도 강조하지 않은 채 켜진다)
     * @param {() => number} initialDigit @returns {boolean} 켜졌는가
     */
    toggleCandidateView: initialDigit => {
      candidateMask = candidateMask === null ? (1 << initialDigit()) >>> 1 : null;
      multiCandidate = false;
      candidateCount = 0;
      viewing = candidateMask !== null;
      return viewing;
    },
    /** 보기 모드에서 후보 → 놓인 숫자로 옮긴다(보기는 켜진 채) */
    viewPlaced: () => {
      viewing = true;
      candidateMask = null;
      multiCandidate = false;
      candidateCount = 0;
    },
    toggleMultiCandidate: () => {
      multiCandidate = !multiCandidate;
    },
    /**
     * 후보 개수 필터(2개·3개, 서로 배타적, 다시 누르면 끔). 켜는 순간 강조 숫자를 푼다. 보기가 꺼져 있으면 그대로
     * @param {2 | 3} count @returns {0 | 2 | 3} 지금 필터
     */
    toggleCandidateCount: count => {
      if (candidateMask === null) return candidateCount;
      candidateCount = candidateCount === count ? 0 : count;
      if (candidateCount) candidateMask = 0;
      return candidateCount;
    },
    /**
     * 후보 위치 보기에서 숫자를 누른다: 더하기(extend·다중 강조)거나, 그 숫자만(다시 누르면 아무것도). 보기가 꺼져 있으면 그대로
     * @param {number} digit @param {boolean} extend @returns {number | null} 지금 강조 비트(꺼져 있으면 null)
     */
    inspect: (digit, extend) => {
      if (candidateMask === null) return null;
      const bit = 1 << (digit - 1);
      return (candidateMask = extend || multiCandidate ? candidateMask ^ bit : candidateMask === bit ? 0 : bit);
    },

    // ---- 판 수명·저장 ----
    /**
     * 새 판·만드는 중·직접 입력: 모드와 강조를 처음으로(기본 모드는 eliminates에 따른다). 선택은 부르는 쪽이 따로 정한다
     */
    reset: () => {
      mode = baseMode();
      activeDigit = 0;
      removeNotes = false;
      pickingColor = false;
      candidateMask = null;
      multiCandidate = false;
      candidateCount = 0;
      digitFocus = 0;
      viewing = false;
      multi = false;
    },
    /**
     * 지금 탐색 맥락을 저장할 모양으로(정규화 전). 입력 숫자는 숫자 우선일 때만, candidateMap은 색칠 모드에서 후보 보기를 켜 둔 때만
     * @returns {PlayView}
     */
    capture: () => ({
      head,
      selection: [...selection],
      mode,
      multi,
      digitFocus,
      strip: colorMode() ? pickingColor : candidateMask !== null,
      candidateMask: candidateMask ?? 0,
      ...(colorMode() && candidateMask !== null ? { candidateMap: /** @type {const} */ (true) } : {}),
      activeColor: 0,
      activeDigit: digitFirst() ? activeDigit : 0,
    }),
    /**
     * 저장한 탐색 맥락을 되돌린다(이어서 풀 때). 이 판에서 쓸 수 없는 모드는 빼고 되돌린다 — 후보 제거 연습은 늘 메모 모드.
     * 메모 빼기·다중 강조·후보 개수 필터는 저장하지 않으므로 건드리지 않는다(부르기 전에 reset한다)
     * @param {PlayView} view normalizeView를 거친 값
     */
    apply: view => {
      restoreSelection(view);
      mode = eliminates() && view.mode === "value" ? "note" : view.mode;
      // 재개 후 첫 칸 누르기는 선택이다. 숫자는 그 화면에서 다시 고른다.
      activeDigit = 0;
      multi = view.multi;
      digitFocus = view.digitFocus;
      viewing = false;
      pickingColor = colorMode() && view.strip;
      // 후보 위치 보기: 0은 "켜 두었지만 고른 숫자 없음"이라 null(꺼짐)과 다르다
      candidateMask =
        view.candidateMap || (!colorMode() && view.strip) || view.candidateMask ? view.candidateMask : null;
    },
  });
};

/** @typedef {ReturnType<typeof createPlayView>} PlayViewState */
