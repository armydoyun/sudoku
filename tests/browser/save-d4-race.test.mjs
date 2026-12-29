// SAVE-01D4 D4-4A CP-a: 실제 비공개 검증 산출물(deploy-d4)의 두 탭(같은 origin의 서로 다른 문서) 저장 경쟁.
// 저장 권위는 실제 전환 UI(migrateSave → startSave)로 만든 IDB다(시험이 IDB 레코드·marker를 직접 만들지 않는다).
// 경쟁은 두 가지로 만든다. 결정적: 한 탭의 head 트랜잭션을 첫 쓰기 뒤 커밋 전으로 붙잡고(spin) 그동안 다른 탭이 같은 판단 근거(guard·
// 메모리 판)로 저장을 요청한 뒤 놓는다 — 두 계획이 겹치는 최악의 순서를 매번 만든다. 자유: 두 탭의 키 입력을 동시에 보낸다(순서는 브라우저가 정함).
// 판정은 시험대 문서가 별도 연결로 읽은 head(rev·receipt·raw)와 intent 기록, 각 탭이 실제로 쓴 intent(operation ID·상태)로 한다.
// docs/SAVE_01D4_DESIGN.md §14 · 원자료 docs/evidence/save-01d4/d4-4a-race.txt(D4-RACE 줄)
import assert from "node:assert/strict";
import fs from "node:fs";
import { test } from "node:test";
import { serializeGame } from "../../js/core/game.js";
import { generatePractice } from "../../js/core/practice.js";
import { TUTORIAL } from "../../js/core/tutorial.js";
import * as P from "./helpers/d4-product.mjs";
import { openHomeRow, openResultMore, openSettings } from "./helpers/app.mjs";

const env = P.d4Suite("save-d4-race");

/** 저장소를 준비하고 A가 실제 전환 UI로 IDB로 바꾼 뒤, B를 연다(opener 유무 선택) */
async function twoTabs(t, raw, { opener = false } = {}) {
  const ctx = await P.context(env, t);
  const labPage = await P.lab(env, ctx);
  await labPage.evaluate(raw => {
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
  }, raw);
  const errors = [];
  const a = await P.openD4(env, ctx, errors);
  await P.switchToIdb(a);
  const b = opener ? await P.openFrom(env, ctx, a, errors) : await P.openD4(env, ctx, errors);
  await b.locator("#mode-list .menu-row").first().waitFor();
  assert.equal(await b.evaluate(() => window.opener !== null), opener);
  return { ctx, labPage, a, b, errors };
}

/** 각 탭이 이 구간에서 쓴 operation(ID → 마지막 상태) */
const opsOf = list => {
  /** @type {Record<string, string>} */
  const ops = {};
  for (const e of list) if (e.kind === "idb:put" && e.detail.key === "intent") ops[e.detail.id] = e.detail.state;
  return ops;
};

/**
 * 공통 불변식: (1) head revision은 커밋한 operation 수만큼만 올랐다(숨은 쓰기·중복 커밋 0) (2) head receipt는 커밋한 operation 중 하나
 * (3) 디스크에 남은 기록은 커밋하지 못한 operation의 pending뿐(꾸민 committed 0) (4) 같은 ID가 두 번 커밋되지 않았다
 */
function invariants(base, disk, opsA, opsB, foreign = {}) {
  const all = { ...opsA, ...opsB };
  assert.equal(
    Object.keys(all).length,
    Object.keys(opsA).length + Object.keys(opsB).length,
    "두 탭의 operation ID는 겹치지 않는다"
  );
  const committed = Object.entries(all)
    .filter(([, s]) => s === "committed")
    .map(([id]) => id);
  assert.equal(disk.head.rev.n, base.head.rev.n + committed.length, "revision 증가 = 커밋한 operation 수");
  if (committed.length) assert.ok(committed.includes(disk.head.receipt.id), "head receipt는 커밋한 operation");
  for (const record of disk.intents) {
    if (foreign[record.id]) continue;
    assert.equal(record.state, "pending", `남은 기록은 pending뿐: ${JSON.stringify(record)}`);
    assert.equal(all[record.id], "pending", "남은 pending은 커밋하지 못한 이 시험의 operation");
  }
  return committed;
}

/** 결정적 경쟁: first의 head 트랜잭션을 커밋 전으로 붙잡은 채 second가 요청하고, 놓는다 */
async function interleave(first, second, actFirst, actSecond) {
  await first.evaluate(() => window.__gate("head", "spin"));
  await actFirst();
  await first.waitForFunction(() => window.__d4.some(e => e.kind === "gate:spin"));
  const from = await P.mark(second);
  await actSecond();
  // second의 저장이 쓰기 트랜잭션(prepare)을 요청할 때까지: 같은 저장소라 붙잡힌 트랜잭션 뒤에서 기다린다. second의 판단 근거(guard·메모리 판)는
  // 이미 정해졌고, 계획은 first가 커밋한 뒤의 head 위에서 세워진다
  await second.waitForFunction(
    from => window.__d4.slice(from).some(e => e.kind === "idb:tx-start" && e.detail.mode === "readwrite"),
    from
  );
  await second.waitForTimeout(200);
  await first.evaluate(() => window.__unspin());
}

const settled = async (...pages) => {
  for (const page of pages)
    await page.waitForFunction(() => {
      const log = window.__d4;
      const starts = log.filter(e => e.kind === "idb:tx-start").map(e => e.detail.tx);
      const ends = new Set(log.filter(e => /^idb:tx-(complete|abort)$/.test(e.kind)).map(e => e.detail.tx));
      return starts.every(tx => ends.has(tx));
    });
  await pages[0].waitForTimeout(600);
};

const RUNS = [];
const record = (t, name, data) => {
  RUNS.push({ name, ...data });
  P.evidence(t, name, data);
};

// ───────── 1. 같은 시도의 동시 완료 ─────────

async function sameAttempt(t, { opener, order, free }) {
  const g = P.almostDone(4243, `same-${opener ? "o" : "n"}-${order}-${free ? "f" : "d"}`);
  const { labPage, a, b, errors } = await twoTabs(t, { "sudoku.current": g.raw }, { opener });
  await P.continueGame(a);
  await P.continueGame(b);
  await a.locator(`.cell[data-index="${g.last}"]`).click();
  await b.locator(`.cell[data-index="${g.last}"]`).click();
  await settled(a, b);
  const base = await P.readDb(labPage);
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  const [x, y] = order === "a-first" ? [a, b] : [b, a];
  if (free) await Promise.all([x.keyboard.press(g.digit), y.keyboard.press(g.digit)]);
  else
    await interleave(
      x,
      y,
      () => x.keyboard.press(g.digit),
      () => y.keyboard.press(g.digit)
    );
  await a.locator("#result-card:not([hidden])").waitFor();
  await b.locator("#result-card:not([hidden])").waitFor();
  await settled(a, b);
  const disk = await P.readDb(labPage);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const committed = invariants(base, disk, opsA, opsB);
  const raw = disk.head.raw;
  const done = P.parse(raw["sudoku.attempts"]).done;
  const history = P.parse(raw["sudoku.history"]).items;
  const wins = P.parse(raw["sudoku.records"]).levels.easy.wins;
  assert.deepEqual(
    done.filter(id => id === g.attemptId),
    [g.attemptId],
    "끝낸 시도 ID는 한 번"
  );
  assert.equal(history.length, 1, "완료 이력 하나");
  assert.equal(wins, 1, "승리 집계 한 번");
  assert.equal(committed.length, 1, "완료를 커밋한 operation은 하나");
  const states = [...Object.values(opsA), ...Object.values(opsB)].sort();
  assert.deepEqual(states, ["committed", "noop"], "다른 탭은 같은 시도를 다시 세지 않고 noop으로 끝난다");
  assert.equal(raw["sudoku.current"], undefined, "끝낸 판은 지워졌다");
  assert.deepEqual(disk.intents, [], "정산된 기록은 정리됐다(남은 증거 0)");
  for (const page of [a, b])
    assert.equal(await page.locator("#save-alert").evaluate(n => n.classList.contains("is-invisible")), true);
  assert.deepEqual(errors, []);
  record(t, "same-attempt", {
    opener,
    order,
    free,
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsA,
    b: opsB,
    done,
    history: history.length,
    wins,
  });
}

for (const opener of [false, true])
  for (const order of ["a-first", "b-first"])
    test(`CP-a 같은 시도 동시 완료(결정적, opener=${opener}, ${order}): 커밋 하나 + noop 하나, 이력·집계·시도 ID 각 한 번`, async t => {
      await sameAttempt(t, { opener, order, free: false });
    });
for (let i = 0; i < 6; i++)
  test(`CP-a 같은 시도 동시 완료(자유 ${i + 1}/6, opener=${i % 2 === 1}): 중복 완료 0`, async t => {
    await sameAttempt(t, { opener: i % 2 === 1, order: i % 4 < 2 ? "a-first" : "b-first", free: true });
  });

// ───────── 2. 같은 저장 칸(guard) 경쟁 ─────────

async function guardRace(t, { opener, free }) {
  const { labPage, a, b, errors } = await twoTabs(t, { "sudoku.current": P.plainGame(9, "guard") }, { opener });
  const [cell] = P.emptyCells(9);
  await P.continueGame(a);
  await P.continueGame(b);
  await a.locator(`.cell[data-index="${cell}"]`).click();
  await b.locator(`.cell[data-index="${cell}"]`).click();
  await settled(a, b);
  const base = await P.readDb(labPage);
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  if (free) await Promise.all([a.keyboard.press("3"), b.keyboard.press("4")]);
  else
    await interleave(
      a,
      b,
      () => a.keyboard.press("3"),
      () => b.keyboard.press("4")
    );
  await settled(a, b);
  // 충돌 뒤 자동 재실행이 없는지 볼 시간
  await a.waitForTimeout(1500);
  const disk = await P.readDb(labPage);
  const la = await P.since(a, ma);
  const lb = await P.since(b, mb);
  const opsA = opsOf(la);
  const opsB = opsOf(lb);
  const committed = invariants(base, disk, opsA, opsB);
  assert.equal(committed.length, 1, "같은 판(guard)에 대한 두 쓰기 중 하나만 커밋");
  const winner = opsA[committed[0]] ? "a" : "b";
  const loser = winner === "a" ? b : a;
  const loserOps = winner === "a" ? opsB : opsA;
  const board = P.parse(disk.head.raw["sudoku.current"]).board;
  assert.equal(board[cell], winner === "a" ? "3" : "4", "head의 칸은 커밋한 쪽의 값");
  assert.deepEqual(Object.values(loserOps), ["pending"], "진 쪽은 prepare만 있고 커밋으로 꾸미지 않는다");
  assert.deepEqual(
    disk.intents.map(i => i.id),
    Object.keys(loserOps),
    "진 쪽의 pending 증거는 지우지 않는다"
  );
  assert.equal(await loser.locator("#save-alert .btn-label").textContent(), "저장 충돌");
  assert.equal(
    await loser.locator(`.cell[data-index="${cell}"]`).textContent(),
    winner === "a" ? "4" : "3",
    "진 쪽의 입력은 그 탭 메모리에 남는다(버리지 않는다)"
  );
  const loserPrepares = P.preparedIds(winner === "a" ? lb : la);
  assert.equal(loserPrepares.length, 1, "충돌 뒤 새 ID로 다시 실행하지 않는다");
  assert.deepEqual(errors, []);
  record(t, "guard", {
    opener,
    free,
    winner,
    rev: [base.head.rev.n, disk.head.rev.n],
    a: opsA,
    b: opsB,
    left: disk.intents.length,
  });
}

for (const opener of [false, true])
  test(`CP-a 같은 판(guard) 경쟁(결정적, opener=${opener}): 오래된 guard로 덮어쓰기 0, 진 쪽은 충돌·pending 보존·재실행 0`, async t => {
    await guardRace(t, { opener, free: false });
  });
for (let i = 0; i < 6; i++)
  test(`CP-a 같은 판(guard) 경쟁(자유 ${i + 1}/6, opener=${i % 2 === 1}): 덮어쓰기 0`, async t => {
    await guardRace(t, { opener: i % 2 === 1, free: true });
  });

// ───────── 3. 서로 다른 시도의 동시 완료(현재 판 · 보관함 판) ─────────

async function differentAttempts(t, { opener, free }) {
  const x = P.almostDone(4243, "diff-x");
  const y = P.almostDone(4244, "diff-y");
  const { labPage, a, b, errors } = await twoTabs(
    t,
    { "sudoku.current": x.raw, "sudoku.library": `[${y.raw}]` },
    { opener }
  );
  await P.continueGame(a);
  await b.locator("#open-library").click();
  await b.locator("#library-list .menu-row").last().click();
  await b.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  await a.locator(`.cell[data-index="${x.last}"]`).click();
  await b.locator(`.cell[data-index="${y.last}"]`).click();
  await settled(a, b);
  const base = await P.readDb(labPage);
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  if (free) await Promise.all([a.keyboard.press(x.digit), b.keyboard.press(y.digit)]);
  else
    await interleave(
      a,
      b,
      () => a.keyboard.press(x.digit),
      () => b.keyboard.press(y.digit)
    );
  await a.locator("#result-card:not([hidden])").waitFor();
  await b.locator("#result-card:not([hidden])").waitFor();
  await settled(a, b);
  const disk = await P.readDb(labPage);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const committed = invariants(base, disk, opsA, opsB);
  const raw = disk.head.raw;
  assert.equal(committed.length, 2, "두 완료 모두 커밋");
  assert.deepEqual([...P.parse(raw["sudoku.attempts"]).done].sort(), ["diff-x", "diff-y"], "두 시도 ID 모두");
  assert.equal(P.parse(raw["sudoku.history"]).items.length, 2, "완료 이력 둘");
  assert.equal(P.parse(raw["sudoku.records"]).levels.easy.wins, 2, "승리 집계 둘");
  assert.equal(raw["sudoku.current"], undefined);
  assert.ok(
    !(P.parse(raw["sudoku.library"] ?? "[]") ?? []).some(g => g.attemptId === "diff-y"),
    "끝낸 보관함 판은 빠졌다"
  );
  assert.deepEqual(disk.intents, []);
  assert.deepEqual(errors, []);
  record(t, "different-attempts", { opener, free, rev: [base.head.rev.n, disk.head.rev.n], a: opsA, b: opsB });
}

for (const opener of [false, true])
  test(`CP-a 서로 다른 시도 동시 완료(결정적, opener=${opener}): 두 완료의 공유 키(시도 ID·이력·집계)가 모두 남는다`, async t => {
    await differentAttempts(t, { opener, free: false });
  });
test("CP-a 서로 다른 시도 동시 완료(자유): 유실 0", async t => {
  await differentAttempts(t, { opener: false, free: true });
});

// ───────── 4. 설정 · 기록 · 즐겨찾기 · 현재 판의 서로 다른 저장 전환 ─────────

test("CP-a 서로 다른 전환(결정적): 설정 변경 ↔ 완료(기록·이력) ↔ 즐겨찾기 ↔ 현재 판 입력이 서로를 지우지 않는다", async t => {
  const x = P.almostDone(4243, "mix-x");
  const { labPage, a, b, errors } = await twoTabs(t, { "sudoku.current": x.raw });
  await P.continueGame(b);
  await b.locator(`.cell[data-index="${x.last}"]`).click();
  await openSettings(a, "screen");
  await a.locator("#settings[open] #set-scheme").waitFor();
  await settled(a, b);
  const base = await P.readDb(labPage);
  const schemeBefore = P.parse(base.head.raw["sudoku.settings"] ?? "null")?.scheme ?? null;
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  // (1) B의 완료가 커밋 전인 동안 A가 설정을 바꾼다
  await interleave(
    b,
    a,
    () => b.keyboard.press(x.digit),
    () => a.locator('#set-scheme button[aria-pressed="false"]').first().click()
  );
  await b.locator("#result-card:not([hidden])").waitFor();
  await settled(a, b);
  const mid = await P.readDb(labPage);
  const scheme = P.parse(mid.head.raw["sudoku.settings"]).scheme;
  assert.notEqual(scheme, schemeBefore, "설정 변경이 남았다");
  assert.deepEqual(P.parse(mid.head.raw["sudoku.attempts"]).done, ["mix-x"], "완료가 남았다");
  assert.equal(P.parse(mid.head.raw["sudoku.history"]).items.length, 1);
  // (2) B가 결과 카드에서 즐겨찾기를 넣는 동안(커밋 전) A가 설정을 한 번 더 바꾼다
  await a.locator("#settings").evaluate(d => /** @type {HTMLDialogElement} */ (d).close());
  await openSettings(a, "screen");
  await openResultMore(b);
  await interleave(
    b,
    a,
    () => b.locator("#result-favorite").click(),
    () => a.locator('#set-scheme button[aria-pressed="false"]').first().click()
  );
  await settled(a, b);
  const disk = await P.readDb(labPage);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const committed = invariants(base, disk, opsA, opsB);
  assert.equal(committed.length, 4, "네 전환 모두 커밋");
  assert.notEqual(P.parse(disk.head.raw["sudoku.settings"]).scheme, scheme, "두 번째 설정 변경");
  assert.equal(P.parse(disk.head.raw["sudoku.favorites"]).items.length, 1, "즐겨찾기 하나");
  assert.equal(await b.locator("#result-favorite").getAttribute("aria-pressed"), "true");
  assert.deepEqual(P.parse(disk.head.raw["sudoku.attempts"]).done, ["mix-x"], "완료는 그대로");
  assert.equal(P.parse(disk.head.raw["sudoku.records"]).levels.easy.wins, 1);
  assert.deepEqual(errors, []);
  record(t, "transitions", { rev: [base.head.rev.n, disk.head.rev.n], a: opsA, b: opsB });
});

test("CP-a 서로 다른 전환(결정적): 해법 연습 칸 저장 ↔ 다른 탭의 현재 판 저장이 서로를 지우지 않는다(두 방향)", async t => {
  const { technique } = TUTORIAL[0];
  const practice = generatePractice(technique, 123456);
  const key = `sudoku.practice.${technique}`;
  const practiceCells = practice.puzzle.flatMap((d, i) => (d ? [] : [i])).slice(0, 2);
  const currentCells = P.emptyCells(9, 2);
  const { labPage, a, b, errors } = await twoTabs(t, {
    "sudoku.current": P.plainGame(9, "mix-p"),
    [key]: JSON.stringify({ ...serializeGame(practice), practiced: false }),
  });
  await openHomeRow(a, "#open-glossary");
  await a.locator(`#glossary [data-technique="${technique}"]`).click();
  await a.locator("#technique-practice").click();
  await a.locator('body[data-screen="play"]').waitFor();
  await a.locator(".board-wrap:not(.is-loading) .cell.is-given").first().waitFor();
  await P.continueGame(b);
  await settled(a, b);
  const base = await P.readDb(labPage);
  const ma = await P.mark(a);
  const mb = await P.mark(b);
  // (1) 연습 칸(A)이 커밋 전인 동안 현재 판(B) (2) 반대 방향
  await interleave(
    a,
    b,
    () => P.enterAt(a, practiceCells[0], 5),
    () => P.enterAt(b, currentCells[0], 5)
  );
  await settled(a, b);
  await interleave(
    b,
    a,
    () => P.enterAt(b, currentCells[1], 6),
    () => P.enterAt(a, practiceCells[1], 6)
  );
  await settled(a, b);
  const disk = await P.readDb(labPage);
  const opsA = opsOf(await P.since(a, ma));
  const opsB = opsOf(await P.since(b, mb));
  const committed = invariants(base, disk, opsA, opsB);
  assert.equal(committed.length, 4, "네 저장 모두 커밋");
  const saved = P.parse(disk.head.raw[key]).board;
  const current = P.parse(disk.head.raw["sudoku.current"]).board;
  assert.deepEqual([saved[practiceCells[0]], saved[practiceCells[1]]], ["5", "6"], "연습 칸의 두 입력");
  assert.deepEqual([current[currentCells[0]], current[currentCells[1]]], ["5", "6"], "현재 판의 두 입력");
  assert.equal(P.parse(disk.head.raw["sudoku.current"]).attemptId, "mix-p", "현재 판은 연습 판으로 바뀌지 않는다");
  assert.deepEqual(errors, []);
  record(t, "practice-slot", { rev: [base.head.rev.n, disk.head.rev.n], a: opsA, b: opsB });
});

// ───────── 5. 일반 백업 가져오기와 다른 탭의 저장 ─────────

for (const first of ["import", "save"])
  test(`CP-a 백업 가져오기 ↔ 다른 탭 저장(결정적, 먼저 커밋 중: ${first}): 보고한 성공은 head에 남고, 오래된 판단으로 가져온 판을 덮지 않는다`, async t => {
    const { labPage, a, b, errors } = await twoTabs(t, { "sudoku.current": P.plainGame(9, "imp-old") });
    // 가져올 백업: 다른 판 하나를 현재 판으로 가진 v2 백업(같은 제품의 백업 형식을 그대로 받는다)
    await P.openData(a);
    const exported = JSON.parse(await P.download(a, () => a.locator("#backup-export").click()));
    await P.closeData(a);
    const replacement = JSON.parse(P.plainGame(11, "imp-new"));
    const file = { ...exported, data: { ...exported.data, "sudoku.current": replacement } };
    const [cell] = P.emptyCells(9);
    await P.continueGame(b);
    await b.locator(`.cell[data-index="${cell}"]`).click();
    await P.openData(a);
    const [chooser] = await Promise.all([a.waitForEvent("filechooser"), a.locator("#backup-import").click()]);
    await chooser.setFiles({ name: "b.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(file)) });
    await a.waitForFunction(
      () => !(/** @type {HTMLButtonElement} */ (document.querySelector("#backup-restore"))?.disabled)
    );
    await a.locator("#backup-restore").click();
    await settled(a, b);
    const base = await P.readDb(labPage);
    const mb = await P.mark(b);

    const restore = () => a.locator("#backup-restore").click();
    const enter = () => b.keyboard.press("6");
    const loaded = a.waitForEvent("load", { timeout: 20_000 }).catch(() => null);
    if (first === "import") await interleave(a, b, restore, enter);
    else await interleave(b, a, enter, restore);
    const reloaded = await loaded;
    await settled(b);
    await b.waitForTimeout(1500);
    const disk = await P.readDb(labPage);
    const opsB = opsOf(await P.since(b, mb));
    const current = P.parse(disk.head.raw["sudoku.current"]);
    record(t, "import", {
      first,
      reloaded: Boolean(reloaded),
      rev: [base.head.rev.n, disk.head.rev.n],
      b: opsB,
      receipt: disk.head.receipt?.id?.slice(0, 8),
      current: current?.attemptId,
      left: disk.intents.map(i => `${i.state}:${opsB[i.id] ? "b" : "importer"}`),
    });
    assert.ok(reloaded, "가져오기는 성공하고 문서를 다시 연다");
    // 가져오기 문서는 커밋 직후 다시 열린다: 정리 전에 문서가 끝나면 자기 기록(committed)이 남는다(관측: 남을 때와 안 남을 때가 있다).
    // 남았다면 head receipt와 그 revision에 정확히 맞는 committed여야 한다(꾸민 기록 아님)
    const leftovers = disk.intents.filter(i => !opsB[i.id]);
    assert.ok(leftovers.length <= 1, "가져오기 문서가 남긴 기록은 많아야 하나");
    for (const left of leftovers) {
      assert.equal(left.state, "committed");
      assert.equal(left.id, disk.head.receipt.id, "가져오기가 마지막 커밋");
      assert.deepEqual(left.rev, disk.head.rev);
    }
    assert.equal(current?.attemptId, "imp-new", "가져온 판이 남는다(경쟁 판이 대신 남지 않는다)");
    const bState = Object.values(opsB);
    if (first === "import") {
      // 가져오기 뒤 B의 오래된 판단(옛 판 guard)은 커밋되지 않는다
      assert.deepEqual(bState, ["pending"], "B는 충돌로 멈추고 꾸미지 않는다");
      assert.equal(await b.locator("#save-alert .btn-label").textContent(), "저장 충돌");
      assert.deepEqual(
        disk.intents.filter(i => opsB[i.id]).map(i => i.state),
        ["pending"],
        "B의 pending 증거 보존"
      );
      assert.equal(disk.head.rev.n, base.head.rev.n + 1, "가져오기 커밋 하나만");
    } else {
      // B가 먼저 커밋했고 가져오기(사용자가 확인한 전체 교체)가 그 위에 커밋됐다
      assert.deepEqual(bState, ["committed"]);
      assert.equal(disk.head.rev.n, base.head.rev.n + 2, "B 저장 + 가져오기");
      assert.deepEqual(
        disk.intents.filter(i => opsB[i.id]),
        [],
        "B의 기록은 정리됐다"
      );
    }
    assert.deepEqual(errors, []);
  });

test("CP-a 원자료 기록", () => {
  if (process.env.D4_RACE_OUT)
    fs.writeFileSync(process.env.D4_RACE_OUT, RUNS.map(r => JSON.stringify(r)).join("\n") + "\n");
});
