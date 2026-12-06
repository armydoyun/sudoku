// 인쇄 미리보기와 인쇄용 페이지는 같은 퍼즐 데이터를 사용한다.
import { requestPuzzle } from "../app/generate-client.js";
import { MAX_SEED, noteDigits } from "../core/game.js";
import { practiceScene } from "../core/practice.js";
import { button, dropdown, segmented, setSegmented, toggle } from "./components.js";
import { el, fieldRow, fillDialog } from "./dom.js";
import { DIFFICULTY_INFO, DIFFICULTY_ORDER } from "./home.js";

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
  const grid = svg("svg", {
    class: "print-grid",
    viewBox: `-2 -2 ${BOARD + 4} ${BOARD + 4}`,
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
      grid.append(svg("text", { x: x + 4, y: y + 5, class: "print-mark" }, "ABCDEF"[colors[i] - 1]));
    }
  }
  return grid;
};

/** @param {PrintPuzzle[]} puzzles @param {{ worksheet: boolean, answers: boolean, current: boolean, perSheet: number }} options */
const sheets = (puzzles, { worksheet, answers, current, perSheet }) => {
  const print = el("div", { class: "print-document" });
  /** @param {string} title @param {number} perPage @param {boolean} answer */
  const addPages = (title, perPage, answer) => {
    for (let start = 0; start < puzzles.length; start += perPage) {
      const page = el(
        "section",
        {
          class: [
            "print-page",
            worksheet && (answer ? "print-answer-sheet" : "print-worksheet"),
            perPage === 4 && "print-two-columns",
          ]
            .filter(Boolean)
            .join(" "),
        },
        el("h3", { text: title })
      );
      const boards = el("div", { class: "print-boards" });
      for (const [i, puzzle] of puzzles.slice(start, start + perPage).entries()) {
        boards.append(
          el(
            "figure",
            { class: "print-puzzle" },
            el("figcaption", { text: worksheet ? `${start + i + 1}. ${puzzle.name}` : puzzle.name }),
            printBoard(puzzle, answer)
          )
        );
      }
      page.append(boards);
      if (!answer && puzzles.some(p => p.colors?.some(Boolean))) {
        page.append(el("p", { class: "print-legend", text: "색칠한 칸은 같은 색끼리 A–F로 표시했어요." }));
      }
      print.append(page);
    }
  };
  addPages(worksheet ? "스도쿠 학습지" : current ? "스도쿠 · 풀던 상태" : "스도쿠", worksheet ? perSheet : 1, false);
  if (answers) addPages("스도쿠 정답지", worksheet ? 4 : 1, true);
  return print;
};

/**
 * @param {HTMLDialogElement} dialog
 * @param {{ nextSeed: () => number, source?: { game: Game, name: string } }} config
 */
export const openPrint = (dialog, { nextSeed, source }) => {
  const output = /** @type {HTMLElement} */ (document.getElementById("print-output"));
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
    const { game, name } = source;
    const scene = practiceScene(game);
    const originalNotes = game.practiceCandidates ?? (scene?.step.eliminations.length ? scene.cands : null);
    const show = (/** @type {boolean} */ progress) => {
      current = progress;
      puzzles = [
        {
          name,
          puzzle: game.puzzle,
          solution: game.solution,
          board: progress ? game.board : game.puzzle,
          notes: progress ? game.notes : originalNotes,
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
      options: DIFFICULTY_ORDER.map(value => ({ value, label: DIFFICULTY_INFO[value].name })),
      value: level,
      onChange: value => {
        level = value;
        invalidate();
      },
    });
    const quantity = dropdown({
      id: "print-quantity",
      label: "문제 수",
      options: [2, 4, 6, 8].map(value => ({ value, label: `${value}문제` })),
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
            made.push({ name: `${DIFFICULTY_INFO[level].name} No. ${number}`, puzzle, solution });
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
