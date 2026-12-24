// 결과 카드의 난이도 한 줄: "가장 어려운 해법"은 풀이기가 실제로 쓴 해법 중 등급·점수가 가장 높은 것(풀이 요약의 첫 해법과 같다)
import { test } from "node:test";
import assert from "node:assert/strict";
import { ALL_TECHNIQUE_BY_ID, HINT_ONLY_IDS } from "../../js/core/logic/extended.js";
import { generatePuzzle } from "../../js/core/generator.js";
import { ratingLine } from "../../js/ui/play-result.js";

/** @param {string} line */
const shown = line => /^가장 어려운 (?:확장 )?해법: (.+)\((?:기초|중급|고급|전문가)\)/.exec(line)?.[1];
const harder = (a, b) => a.tier - b.tier || a.score - b.score;

test("가장 어려운 해법: 같은 등급에서 먼저 쓴 해법이 아니라 점수가 가장 높은 해법을 적는다", () => {
  let differs = 0;
  for (const [seed, level] of /** @type {const} */ ([
    [37, "medium"],
    [1, "medium-plus"],
    [3, "hard-plus"],
    [8, "hard-plus"],
    [13, "hard-plus"],
    [5, "easy"],
  ])) {
    const { rating } = generatePuzzle(seed, level);
    const used = Object.keys(rating.counts).map(id => ALL_TECHNIQUE_BY_ID[id]);
    const name = shown(ratingLine({ rating, difficulty: level }));
    const t = used.find(x => x.name === name);
    assert.ok(t, `${level} ${seed}: 쓰지 않은 해법 ${name}`);
    for (const other of used) assert.ok(harder(other, t) <= 0, `${level} ${seed}: ${name}보다 ${other.name}이 어렵다`);
    if (harder(ALL_TECHNIQUE_BY_ID[rating.hardest], t) < 0) differs++;
  }
  assert.ok(differs >= 5, "처음 쓴 해법과 가장 어려운 해법이 다른 판으로 확인했다");
});

test("가장 어려운 해법: 문장 모양과 횟수, 기록이 없는 예전 판", () => {
  const counts = { "hidden-single": 40, pointing: 1, "naked-pair": 2 };
  const rating = { tier: 2, score: 730, hardest: "pointing", hardCount: 3, counts };
  assert.equal(
    ratingLine({ rating, difficulty: "medium-plus" }),
    "가장 어려운 해법: 네이키드 페어(중급) · 중급 해법 3번 필요 · 난이도 점수 730"
  );
  assert.equal(
    ratingLine({ rating: { ...rating, counts: null, hardCount: null }, difficulty: "medium" }),
    "가장 어려운 해법: 포인팅(중급) · 난이도 점수 730"
  );
  // 끝까지 풀지 못한 직접 입력 판(hardest 없음)과 난이도 기록이 없는 판은 비운다
  assert.equal(ratingLine({ rating: { ...rating, hardest: null }, difficulty: "expert-plus" }), "");
  assert.equal(ratingLine({ rating: null, difficulty: "hard" }), "");
});

test("마스터: 확장 해법 중 가장 어려운 것이라고 밝히고, 횟수는 확장 해법을 쓴 횟수", () => {
  const counts = { "hidden-single": 40, aic: 7, "sashimi-x-wing": 1, "two-string-kite": 1 };
  assert.ok(HINT_ONLY_IDS.has("sashimi-x-wing") && !HINT_ONLY_IDS.has("aic"));
  const rating = { tier: 5, score: 3000, hardest: "sashimi-x-wing", hardCount: 1, counts };
  assert.equal(
    ratingLine({ rating, difficulty: "master" }),
    "가장 어려운 확장 해법: Sashimi X-Wing(고급) · 확장 해법 1번 필요 · 난이도 점수 3000"
  );
});
