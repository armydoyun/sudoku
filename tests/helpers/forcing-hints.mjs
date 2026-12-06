import { readFileSync } from "node:fs";
import { createGame } from "../../js/core/game.js";
import { solve } from "../../js/core/sudoku.js";

export const forcingFixtures = readFileSync(new URL("../fixtures/forcing-hints.jsonl", import.meta.url), "utf8")
  .trim()
  .split("\n")
  .map(line => JSON.parse(line));

const solutions = new Map();
export const fixtureGame = (fixture, notes = fixture.cands) => {
  const puzzle = [...fixture.puzzle].map(Number);
  if (!solutions.has(fixture.puzzle)) solutions.set(fixture.puzzle, solve(puzzle).solution);
  const game = createGame(0, "expert", { puzzle, solution: solutions.get(fixture.puzzle).slice(), custom: true });
  game.board = [...fixture.values].map(Number);
  game.notes = notes.slice();
  return game;
};
