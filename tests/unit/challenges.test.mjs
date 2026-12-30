// 도전장 링크(GROWTH-02): 링크에 담는 시간·힌트의 왕복, 판 식별자 불변, 예전 배포본, 받은 도전의 보관(sudoku.challenge), 결과의 비교 글
import { test } from "node:test";
import assert from "node:assert/strict";
import { CHALLENGE_KEEP, createChallenges } from "../../js/app/challenges.js";
import {
  challengeOf,
  challengeSuffix,
  linkHash,
  parseLink,
  readIncoming,
  sharedHash,
  writeIncoming,
} from "../../js/app/links.js";
import { isBackupKey } from "../../js/core/backup.js";
import { challengeLine } from "../../js/ui/play-result.js";
import { challengeName } from "../../js/ui/puzzle-names.js";

const KEY = "sudoku.challenge";
const BOARD = Array.from({ length: 81 }, (_, i) => i % 10);
const GAMES = [
  { seed: 123, difficulty: "medium-plus" },
  { seed: 5, difficulty: "easy", daily: "2026-12-03" },
  { seed: 0, difficulty: "hard", custom: true, puzzle: BOARD },
];

/** 이 시험의 저장소. blocked이면 쓰기가 거절된다 */
const fakeStorage = (name, initial = {}) => {
  const data = new Map(Object.entries(initial));
  const state = { data, blocked: false };
  Object.defineProperty(globalThis, name, {
    configurable: true,
    value: {
      getItem: k => data.get(k) ?? null,
      setItem: (k, v) => {
        if (state.blocked) throw new Error("full");
        data.set(k, v);
      },
      removeItem: k => {
        if (state.blocked) throw new Error("full");
        data.delete(k);
      },
    },
  });
  return state;
};

test("링크 왕복: 세 종류의 판 모두 시간·힌트가 담기고, 판 식별자는 도전이 없는 링크와 같다", () => {
  for (const game of GAMES) {
    const plain = linkHash(game);
    for (const challenge of [
      { t: 754, h: 0 },
      { t: 1, h: 999 },
      { t: 359_999, h: 2 },
    ]) {
      const link = parseLink(plain + challengeSuffix(challenge));
      assert.deepEqual(link?.challenge, challenge);
      assert.equal(sharedHash(link), plain);
      const { challenge: _, ...puzzle } = link;
      assert.deepEqual(puzzle, parseLink(plain));
    }
    assert.equal("challenge" in parseLink(plain), false);
  }
  assert.equal(challengeSuffix({ t: 754, h: 0 }), "&t=754&h=0");
  assert.equal(challengeSuffix(null), "");
});

test("잘못된 t·h: 도전 없이 판만 연다", () => {
  for (const tail of [
    "&t=0&h=0",
    "&t=-5&h=0",
    "&t=12.5&h=0",
    "&t=360000&h=0",
    "&t=9999999&h=0",
    "&t=0754&h=0",
    "&t=abc&h=0",
    "&t=&h=",
    "&t=754",
    "&h=1",
    "&t=754&h=1000",
    "&t=754&h=-1",
    "&t=754&h=x",
    "&T=754&H=1",
  ])
    for (const game of GAMES) assert.deepEqual(parseLink(linkHash(game) + tail), parseLink(linkHash(game)), tail);
  assert.equal(parseLink("#puzzle=nope-1&t=754&h=0"), null, "판이 틀리면 도전도 없다");
  assert.equal(parseLink("#t=754&h=0"), null);
});

test("예전 배포본(GROWTH-01까지의 parseLink)은 뒤의 &t·&h를 무시하고 같은 판을 연다", () => {
  // 서비스 워커에 남은 예전 배포본의 정규식 그대로다. 링크의 모양을 바꾸면 여기서 드러난다
  const old = hash =>
    /(?:^#|&)daily=([^&]*)/.exec(hash)?.[1] ??
    /(?:^#|&)grid=([^&]*)/.exec(hash)?.[1] ??
    /(?:^#|&)puzzle=([a-z]+(?:-[a-z]+)?)-(\d{1,10})(?:&|$)/.exec(hash)?.slice(1).join("-");
  for (const game of GAMES) {
    const plain = linkHash(game);
    assert.equal(old(plain + challengeSuffix({ t: 754, h: 2 })), plain.split("=")[1]);
  }
});

test("내 기록 → 도전: 화면에 보이는 초, 1초 미만은 1초, 링크에 담을 수 없는 값은 도전 없음", () => {
  assert.deepEqual(challengeOf({ elapsed: 754_999, hints: 2 }), { t: 754, h: 2 });
  assert.deepEqual(challengeOf({ elapsed: 300, hints: 0 }), { t: 1, h: 0 });
  assert.equal(challengeOf({ elapsed: 360_000_000, hints: 0 }), null);
  assert.equal(challengeOf({ elapsed: 1000, hints: 1000 }), null);
});

test("받은 퍼즐 줄(sessionStorage): 도전까지 남아 새로고침해도 이어진다", () => {
  fakeStorage("sessionStorage");
  const link = parseLink("#daily=2026-12-03&t=754&h=2");
  writeIncoming(link);
  assert.deepEqual(readIncoming(), link);
});

test("보관: 같은 판은 새 값으로 바꾸고, 최근 20건만 남기며, 지우면 그 판만 사라진다", () => {
  const { data } = fakeStorage("localStorage");
  const challenges = createChallenges();
  const key = n => `#puzzle=easy-${n}`;
  for (let n = 1; n <= CHALLENGE_KEEP; n++) challenges.put(key(n), { t: n, h: 0 });
  challenges.put(key(1), { t: 100, h: 3 }); // 다시 받은 판은 최근 것이 된다
  challenges.put(key(21), { t: 21, h: 0 });
  assert.equal(CHALLENGE_KEEP, 20);
  assert.equal(Object.keys(JSON.parse(data.get(KEY))).length, 20);
  assert.deepEqual(challenges.get(key(1)), { t: 100, h: 3 });
  assert.equal(challenges.get(key(2)), null, "가장 오래된 것");
  challenges.remove(key(1));
  assert.equal(challenges.get(key(1)), null);
  assert.deepEqual(createChallenges().get(key(21)), { t: 21, h: 0 }, "새로고침한 문서도 읽는다");
  for (let n = 3; n <= 21; n++) challenges.remove(key(n));
  assert.equal(data.has(KEY), false, "빈 목록은 키를 남기지 않는다");
  assert.equal(isBackupKey(KEY), false, "백업에 담지 않는다");
});

test("보관: 손상되거나 모르는 값은 버리고 나머지는 읽는다", () => {
  for (const text of ["{", "null", "[]", '"x"', "7"]) {
    fakeStorage("localStorage", { [KEY]: text });
    assert.equal(createChallenges().get("#puzzle=easy-1"), null, text);
  }
  const good = { t: 5, h: 0 };
  fakeStorage("localStorage", {
    [KEY]: JSON.stringify({
      "#puzzle=easy-1": { ...good, extra: 1 },
      "#puzzle=easy-2": { t: "5", h: 0 },
      "#puzzle=easy-3&t=9&h=0": good,
      other: good,
      "#puzzle=easy-4": null,
    }),
  });
  const challenges = createChallenges();
  assert.deepEqual(challenges.get("#puzzle=easy-1"), good);
  for (const key of ["#puzzle=easy-2", "#puzzle=easy-3&t=9&h=0", "other", "#puzzle=easy-4"])
    assert.equal(challenges.get(key), null, key);
});

test("보관: 저장이 막히면 이 화면에서만 유지하고, 다시 쓸 수 있으면 저장한다", () => {
  const storage = fakeStorage("localStorage");
  storage.blocked = true;
  const challenges = createChallenges();
  challenges.put("#puzzle=easy-1", { t: 5, h: 0 });
  assert.deepEqual(challenges.get("#puzzle=easy-1"), { t: 5, h: 0 });
  assert.equal(storage.data.size, 0);
  storage.blocked = false;
  challenges.put("#puzzle=easy-2", { t: 6, h: 0 });
  assert.deepEqual(Object.keys(JSON.parse(storage.data.get(KEY))), ["#puzzle=easy-1", "#puzzle=easy-2"]);
});

test("글: 도전 이름과 결과의 비교(화면에 보이는 초끼리)", () => {
  assert.equal(challengeName({ t: 754, h: 0 }), "도전 12:34");
  assert.equal(challengeName({ t: 5025, h: 2 }), "도전 1:23:45 · 힌트 2");
  const challenge = { t: 754, h: 0 };
  assert.equal(challengeLine(682_999, challenge), "도전 성공 · 01:12 빠름");
  assert.equal(challengeLine(784_000, challenge), "도전 기록까지 00:30");
  assert.equal(challengeLine(754_999, challenge), "도전 기록과 같음");
});
