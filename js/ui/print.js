// 인쇄 미리보기와 인쇄용 페이지는 같은 퍼즐 데이터를 사용한다.
import { requestPuzzle } from "../app/generate-client.js";
import { MAX_SEED, displayedNotes, noteDigits, practiceStartNotes } from "../core/game.js";
import { button, dropdown, segmented, setSegmented, toggle } from "./components.js";
import { byId, el, fieldRow } from "./dom.js";
import { fillDialog } from "./dialog-layout.js";
import { DIFFICULTY_ORDER, levelName, puzzleName } from "./puzzle-names.js";

/** @typedef {import("../core/game.js").Game} Game */
/** @typedef {Game["difficulty"]} Level */
/** @typedef {{ name: string, puzzle: number[], solution: number[], board?: number[], notes?: number[] | null, colors?: number[] }} PrintPuzzle */

const CELL = 50;
const BOARD = CELL * 9;
const SVG = "http://www.w3.org/2000/svg";

/** @param {string} tag @param {Record<string, string | number>} attrs @param {string} [text] */
const svg = (tag, attrs, text) => {
  const node = document.createElementNS(SVG, tag);
  for (const [name, value] of Object.entries(attrs)) node.setAttribute(name, String(value));
  if (text) node.textContent = text;
  return node;
};

/** @param {PrintPuzzle} puzzle @param {boolean} answer */
const printBoard = ({ name, puzzle, solution, board = puzzle, notes, colors }, answer) => {
  const values = answer ? solution : board;
  // 칸 크기가 달라도(정답지의 작은 판 ~ 한 장을 다 쓰는 판) 판은 칸 안 위쪽 가운데에 정사각형으로 놓인다
  const grid = svg("svg", {
    class: "print-grid",
    viewBox: `-2 -2 ${BOARD + 4} ${BOARD + 4}`,
    preserveAspectRatio: "xMidYMin meet",
    role: "img",
    "aria-label": name,
  });
  const lines = [[], []];
  for (let i = 0; i <= 9; i++) {
    const at = i * CELL;
    lines[Number(i % 3 === 0)].push(`M${at} 0v${BOARD}M0 ${at}h${BOARD}`);
  }
  grid.append(
    svg("path", { d: lines[0].join(""), class: "print-cell-lines" }),
    svg("path", { d: lines[1].join(""), class: "print-box-lines" })
  );
  for (const [i, value] of values.entries()) {
    const x = (i % 9) * CELL;
    const y = Math.floor(i / 9) * CELL;
    if (value) {
      grid.append(
        svg("text", { x: x + 25, y: y + 26, class: puzzle[i] ? "print-given" : "print-digit" }, String(value))
      );
    } else if (!answer && notes?.[i]) {
      for (const digit of noteDigits(notes[i])) {
        grid.append(
          svg(
            "text",
            {
              x: x + 10 + ((digit - 1) % 3) * 15,
              y: y + 10 + Math.floor((digit - 1) / 3) * 15,
              class: "print-note",
            },
            String(digit)
          )
        );
      }
    }
    if (!answer && colors?.[i]) {
      grid.append(svg("text", { x: x + 7, y: y + 8, class: "print-mark" }, "ABCDEF"[colors[i] - 1]));
    }
  }
  return grid;
};

/** 한 장에 놓는 퍼즐 수 → [열, 행]. 판은 칸 안에서 가능한 한 크게 그린다 */
const GRID = /** @type {Record<number, [number, number]>} */ ({
  1: [1, 1],
  2: [1, 2],
  4: [2, 2],
  6: [2, 3],
  9: [3, 3],
});
/** 학습지 정답지는 작게 모아 장당 9개(풀이 확인용) */
const ANSWERS_PER_SHEET = 9;

/**
 * 인쇄 문서: 장마다 [머리(제목 · 이름·날짜 칸) | 판들 | (메모) | 발(범례 · 쪽 번호)]
 * @param {PrintPuzzle[]} puzzles
 * @param {{ worksheet: boolean, answers: boolean, current: boolean, perSheet: number }} options
 */
const sheets = (puzzles, { worksheet, answers, current, perSheet }) => {
  const print = el("div", { class: "print-document" });
  const colored = puzzles.some(p => p.colors?.some(Boolean));
  const plan = [
    {
      title: worksheet ? "스도쿠 학습지" : current ? "스도쿠 · 풀던 상태" : "스도쿠",
      perPage: worksheet ? perSheet : 1,
      answer: false,
    },
    ...(answers ? [{ title: "스도쿠 정답지", perPage: worksheet ? ANSWERS_PER_SHEET : 1, answer: true }] : []),
  ];
  const total = plan.reduce((sum, { perPage }) => sum + Math.ceil(puzzles.length / perPage), 0);
  let pageNo = 0;
  for (const { title, perPage, answer } of plan) {
    const [cols, rows] = GRID[perPage];
    for (let start = 0; start < puzzles.length; start += perPage) {
      pageNo++;
      // 퍼즐 한 판만 있는 문제 장은 남는 아래 자리를 메모 칸으로 쓴다
      const memo = !answer && perPage === 1;
      const head = el(
        "header",
        { class: "print-head" },
        el("h3", { text: title }),
        ...(answer
          ? []
          : [
              el(
                "p",
                { class: "print-fields" },
                el("span", { text: "이름" }),
                el("span", { class: "print-blank" }),
                el("span", { text: "날짜" }),
                el("span", { class: "print-blank" })
              ),
            ])
      );
      const boards = el("div", { class: "print-boards" });
      boards.style.setProperty("--cols", String(cols));
      boards.style.setProperty("--rows", String(rows));
      for (const [i, puzzle] of puzzles.slice(start, start + perPage).entries()) {
        boards.append(
          el(
            "figure",
            { class: "print-puzzle" },
            el("figcaption", {}, ...(worksheet ? [el("strong", { text: `${start + i + 1}.` }), " "] : []), puzzle.name),
            printBoard(puzzle, answer)
          )
        );
      }
      const foot = el(
        "footer",
        { class: "print-foot" },
        el("span", {
          class: "print-legend",
          text: !answer && colored ? "색칠한 칸은 같은 색끼리 A–F로 표시했어요." : "Sudoku",
        }),
        el("span", { class: "print-page-no", text: `${pageNo} / ${total}` })
      );
      print.append(
        el(
          "section",
          {
            class: [
              "print-page",
              worksheet && (answer ? "print-answer-sheet" : "print-worksheet"),
              memo && "print-has-memo",
            ]
              .filter(Boolean)
              .join(" "),
            "data-per-page": String(perPage),
          },
          head,
          boards,
          ...(memo ? [el("div", { class: "print-memo" }, el("span", { text: "메모" }))] : []),
          foot
        )
      );
    }
  }
  return print;
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ nextSeed: () => number, source?: { game: Game, name: string, view?: import("../core/game.js").NoteView } }} config
 */
export const openPrint = (dialog, { nextSeed, source }) => {
  const output = byId("print-output");
  const body = el("div", { class: "print-settings" });
  const preview = el("div", { class: "print-preview", "aria-label": "인쇄 미리보기" });
  const notice = el("p", { class: "notice-slot", role: "status" });
  /** @type {PrintPuzzle[]} */
  let puzzles = [];
  let current = false;
  /** @type {Level} */
  let level = "easy";
  let count = 4;
  let perSheet = 2;

  const print = button({
    id: "print-submit",
    label: "인쇄",
    variant: "primary",
    icon: "print",
    onClick: () => {
      if (!preview.firstElementChild) return;
      output.replaceChildren(preview.firstElementChild.cloneNode(true));
      window.print();
    },
  });
  const answers = toggle({ id: "print-answers", onChange: () => refresh() });

  const refresh = () => {
    preview.replaceChildren();
    output.replaceChildren();
    print.disabled = puzzles.length === 0;
    answers.disabled = print.disabled;
    if (puzzles.length) {
      preview.append(sheets(puzzles, { worksheet: !source, answers: answers.checked, current, perSheet }));
    }
  };

  if (source) {
    const { game, name, view } = source;
    // 원본: 해법 연습이면 시작 후보 메모 · 풀던 상태: 화면에 보이는 메모(자동 정리·자동 후보 설정 그대로)
    const originalNotes = practiceStartNotes(game);
    const show = (/** @type {boolean} */ progress) => {
      current = progress;
      puzzles = [
        {
          name,
          puzzle: game.puzzle,
          solution: game.solution,
          board: progress ? game.board : game.puzzle,
          notes: progress ? displayedNotes(game, view) : originalNotes,
          colors: progress ? game.colors : undefined,
        },
      ];
      refresh();
    };
    const mode = segmented({
      id: "print-mode",
      label: "인쇄할 퍼즐",
      options: [
        ["original", "원본"],
        ["current", "풀던 상태"],
      ],
      value: "original",
      onChange: value => {
        setSegmented(mode, value);
        show(value === "current");
      },
    });
    body.append(mode);
    show(false);
  } else {
    const invalidate = () => {
      puzzles = [];
      notice.textContent = "";
      refresh();
    };
    const difficulty = dropdown({
      id: "print-difficulty",
      label: "난이도",
      options: DIFFICULTY_ORDER.map(value => ({ value, label: levelName(value) })),
      value: level,
      onChange: value => {
        level = value;
        invalidate();
      },
    });
    const quantity = dropdown({
      id: "print-quantity",
      label: "문제 수",
      options: [2, 4, 6, 8, 12].map(value => ({ value, label: `${value}문제` })),
      value: count,
      onChange: value => {
        count = value;
        invalidate();
      },
    });
    const make = button({
      id: "print-generate",
      label: "학습지 만들기",
      onClick: async () => {
        if (make.disabled) return;
        make.disabled = difficulty.disabled = quantity.disabled = true;
        invalidate();
        const seed = nextSeed();
        const active = () => dialog.open && body.isConnected;
        /** @type {PrintPuzzle[]} */
        const made = [];
        try {
          for (let i = 0; i < count && active(); i++) {
            notice.textContent = `문제를 만드는 중… ${i + 1}/${count}`;
            const number = ((seed - 1 + i) % MAX_SEED) + 1;
            const { puzzle, solution } = await requestPuzzle(number, level);
            made.push({ name: puzzleName({ difficulty: level, seed: number }), puzzle, solution });
          }
          if (active()) {
            puzzles = made;
            notice.textContent = `${puzzles.length}문제를 만들었어요.`;
            refresh();
          }
        } catch {
          if (active()) notice.textContent = "학습지를 만들지 못했어요. 다시 시도해 주세요.";
        } finally {
          make.disabled = difficulty.disabled = quantity.disabled = false;
        }
      },
    });
    const layout = segmented({
      id: "print-layout",
      label: "한 장에 인쇄할 문제 수",
      options: [
        ["2", "장당 2문제"],
        ["4", "장당 4문제"],
        ["6", "장당 6문제"],
      ],
      value: String(perSheet),
      onChange: value => {
        setSegmented(layout, value);
        perSheet = Number(value);
        refresh();
      },
    });
    body.append(
      fieldRow({ id: "print-difficulty", label: "난이도", control: difficulty }),
      fieldRow({ id: "print-quantity", label: "문제 수", control: quantity }),
      layout,
      make
    );
    refresh();
  }

  body.append(fieldRow({ id: "print-answers", label: "정답지 포함", control: answers }), preview);
  fillDialog(dialog, {
    title: source ? "퍼즐 인쇄" : "학습지 인쇄",
    body,
    notice,
    actions: [print],
    closeId: "print-close",
  });
  dialog.addEventListener(
    "close",
    () => {
      if (!dialog.open) output.replaceChildren();
    },
    { once: true }
  );
  dialog.showModal();
};
