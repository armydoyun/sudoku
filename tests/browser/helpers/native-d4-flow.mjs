// SAVE-01D4 D4-3: 네이티브 BFCache 시험이 함께 쓰는 제품 조작·관측(helpers/native-d4.mjs의 문서 위에서 돈다).
// 명령 함수는 문서 안에서 실행된다 — 바깥 변수를 쓰지 않고 인자로만 받는다.
import assert from "node:assert/strict";
import { createGame, serializeGame } from "../../../js/core/game.js";
import { SAVE_DB } from "../../../js/app/save-authority.js";
import { readDbInPage } from "./native-d4.mjs";

export const LEASE = "sudoku.saveAuthority";

export const evidence = (t, name, data) => t.diagnostic(`D4-NATIVE ${JSON.stringify({ name, ...data })}`);
export const game = attemptId => ({ ...serializeGame(createGame(9, "easy")), attemptId });

/** @typedef {import("./native-d4.mjs").Doc} Doc */

/** 시작 전 저장소를 채우고 제품 문서를 연다 */
export async function openProduct(run, raw) {
  const seed = await run.doc("/seed.html");
  await seed.eval(raw => {
    for (const [k, v] of Object.entries(raw)) localStorage.setItem(k, v);
  }, raw);
  await seed.leave("assign", "/index.html");
  return run.doc("/index.html");
}

/** 옛 방식으로 시작한 문서에서 실제 전환 UI로 IDB로 바꾸고, 전환 결과의 다시 열기로 새 문서를 연다 */
export async function switchToIdb(run, doc) {
  const result = await doc.eval(async () => {
    const until = window.__until;
    const click = sel => document.querySelector(sel).click();
    await until(() => document.body.dataset.screen === "menu");
    click("#open-settings");
    click('#dialog-tab [data-value="data"]');
    await until(() => document.querySelector("#backup-switch"));
    click("#backup-switch");
    await until(() => document.querySelector("#save-switch[open]"));
    // 전환 준비(저장 상태)가 되어 원본 받기가 켜진 뒤에 누른다
    await until(() => !document.querySelector("#save-switch-export").disabled);
    click("#save-switch-export");
    await until(() => !document.querySelector("#save-switch-kept").disabled);
    click("#save-switch-kept");
    await until(() => !document.querySelector("#save-switch-confirm").disabled);
    click("#save-switch-confirm");
    click("#save-switch-confirm");
    await until(() => document.querySelector("#save-switch-result"));
    return document.querySelector("#save-switch-result").textContent;
  });
  assert.match(result, /저장 방식을 바꿨어요/);
  // 누르면 곧바로 새로고침된다: 명령 결과를 보낸 뒤 누른다(Firefox는 떠나는 문서의 진행 중 요청을 끊는다)
  await doc.eval(() => void setTimeout(() => document.querySelector("#save-switch-reload").click(), 50));
  return run.doc("/index.html");
}

/** 판 화면에 들어가 숫자 하나를 넣고 그 저장(head 트랜잭션 완료)까지 기다린다(idb) 또는 localStorage 쓰기(legacy) */
export async function playAndSave(doc, digit = "5", nth = 0) {
  return doc.eval(
    async ({ digit, nth }) => {
      if (document.body.dataset.screen !== "play") await window.__play();
      const before = window.__n.length;
      const cell = window.__enter(digit, nth);
      await window.__until(() =>
        window.__n
          .slice(before)
          .some(
            e =>
              (e.kind === "idb:tx-complete" && e.detail.kind === "head") ||
              (e.kind === "ls:setItem" && e.detail === "sudoku.current")
          )
      );
      return cell;
    },
    { digit, nth }
  );
}

export const mark = doc => doc.eval(() => window.__n.length);
export const since = (doc, from) => doc.eval(from => window.__n.slice(from), from);
export const status = doc => doc.eval(() => window.__status());
export const lsRaw = doc =>
  doc.eval(() =>
    Object.fromEntries(
      Object.keys(localStorage)
        .filter(k => k.startsWith("sudoku."))
        .sort()
        .map(k => [k, localStorage.getItem(k)])
    )
  );
export const db = doc => doc.eval(readDbInPage, SAVE_DB);
export const heldLeases = doc =>
  doc.eval(async name => (await navigator.locks.query()).held.filter(l => l.name === name).length, LEASE);
export const cellText = (doc, i) =>
  doc.eval(i => document.querySelector(`#board .cell[data-index="${i}"]`).textContent.trim(), i);
/** 사용자 입력: 열린 저장 상태 창이 있으면 닫고(판 키는 대화상자가 열려 있으면 받지 않는다) 숫자를 넣는다. 칸 번호 */
export const typeDigit = (doc, digit, nth) =>
  doc.eval(
    ({ digit, nth }) => {
      const dialog = document.querySelector("#save-status");
      if (dialog.open) dialog.close();
      return window.__enter(digit, nth);
    },
    { digit, nth }
  );
export const pause = (doc, ms) => doc.eval(ms => new Promise(resolve => setTimeout(resolve, ms)), ms);

/** 실제 BFCache 왕복: away 문서로 갔다가(그 사이 onAway) 뒤로 돌아온다. 돌아오지 않으면 실패(성공 표본 아님) */
export async function roundTrip(run, doc, onAway = async () => {}) {
  const from = await mark(doc);
  await doc.leave("assign", "/away.html");
  const away = await run.doc("/away.html");
  await onAway(away);
  await away.leave("back");
  const show = await doc.returned();
  if (!show) await notRestored(run, doc);
  return { from, show };
}

/** BFCache로 돌아오지 않았다: 그 자리에 새로 열린 문서의 notRestoredReasons를 담아 실패한다(성공 표본으로 세지 않는다) */
export async function notRestored(run, doc, extra = {}) {
  const fresh = await run.doc(doc.path, 5000).catch(() => null);
  assert.fail(
    `BFCache 복귀 없음(이 실행은 표본이 아니다): ${JSON.stringify({ hello: fresh?.hello ?? null, ...extra })}`
  );
}

/** 생명주기 원자료 요약: 브라우저 이벤트(isTrusted·persisted)·제품 리스너 순서·쓰기 */
export const lifecycle = events =>
  events
    .filter(e => (e.kind === "ev" && ["pagehide", "pageshow"].includes(e.detail.type)) || e.kind === "run")
    .filter(e => e.kind === "ev" || ["pagehide", "pageshow"].includes(e.detail.type))
    .map(e =>
      e.kind === "ev"
        ? `${e.detail.type}(trusted=${e.detail.trusted},persisted=${e.detail.persisted})`
        : `listener:${e.detail.type}:${e.detail.capture ? "capture" : "bubble"}#${e.detail.n}`
    );
export const idbWrites = events => events.filter(e => e.kind === "idb:put" || e.kind === "idb:add");
export const lsWrites = events => events.filter(e => /^ls:/.test(e.kind));
export const index = (events, test) => events.findIndex(test);
export const isEv = type => e => e.kind === "ev" && e.detail.type === type;

/**
 * 왕복 하나의 기록(그 왕복 앞에서 표시한 자리부터): 브라우저가 낸 실제 pagehide·pageshow가 정확히 한 번씩, pagehide → pageshow 순서이고
 * 둘 다 trusted·persisted인지, 그 사이 capture(시작 entry)가 bubble(main.js 저장)보다 먼저 돌았는지
 */
export function assertNativeTrip(events) {
  const hides = events.filter(isEv("pagehide"));
  const shows = events.filter(isEv("pageshow"));
  assert.deepEqual([hides.length, shows.length], [1, 1], "실제 pagehide·pageshow 한 번씩");
  const [hide] = hides;
  const [show] = shows;
  assert.ok(events.indexOf(hide) < events.indexOf(show), "pagehide → pageshow 순서");
  assert.deepEqual([hide.detail.trusted, hide.detail.persisted], [true, true], "네이티브 persisted pagehide");
  assert.deepEqual([show.detail.trusted, show.detail.persisted], [true, true], "네이티브 persisted pageshow");
  const runs = events
    .slice(events.indexOf(hide), events.indexOf(show))
    .filter(e => e.kind === "run" && e.detail.type === "pagehide");
  const capture = runs.findIndex(e => e.detail.capture);
  const bubble = runs.findIndex(e => !e.detail.capture);
  assert.ok(
    capture >= 0 && bubble > capture,
    "시작 entry의 capture pagehide가 main.js의 bubble pagehide 저장보다 먼저"
  );
}

/** 옛 방식 판을 실제 전환 UI로 IDB로 바꾼 새 문서. 판 화면에서 숫자 하나를 저장해 둔다 */
export async function idbDocument(run, attemptId) {
  const legacy = await openProduct(run, { "sudoku.current": JSON.stringify(game(attemptId)) });
  const doc = await switchToIdb(run, legacy);
  await playAndSave(doc);
  return doc;
}

/** away 문서에서 opener 없는 다른 탭을 연다(같은 제품) */
export async function openPeer(run, away) {
  await away.eval(() => void window.open("/peer.html", "_blank", "noopener"));
  const peer = await run.doc("/peer.html");
  assert.equal(peer.hello.opener, false, "다른 탭은 opener가 없다");
  await peer.eval(() => window.__until(() => document.body.dataset.screen === "menu"));
  return peer;
}

/** 다른 탭이 설정(화면 색)을 바꿔 head·revision을 올린다(현재 판 guard와 무관한 키) */
export const peerSettings = peer =>
  peer.eval(async () => {
    const until = window.__until;
    const before = window.__n.length;
    document.querySelector("#open-settings").click();
    document.querySelector('#dialog-tab [data-value="screen"]').click();
    await until(() => document.querySelector("#settings[open] #set-scheme"));
    const next = [...document.querySelectorAll("#set-scheme button")].find(
      b => b.getAttribute("aria-pressed") !== "true"
    );
    next.click();
    await until(() => window.__n.slice(before).some(e => e.kind === "idb:tx-complete" && e.detail.kind === "head"));
    document.querySelector("#settings").close();
  });

/**
 * 재검증 경계: pagehide 뒤 IDB 쓰기(prepare intent·head)는 돌아온 뒤 재검증 읽기가 완료(제품에 전달)되기 전에는 하나도 없다.
 * 돌아온 뒤 첫 재검증 완료의 위치와 그 앞뒤 쓰기를 돌려준다
 */
export function revalidationBoundary(events) {
  const hide = index(events, isEv("pagehide"));
  const show = index(events, isEv("pageshow"));
  const after = events.slice(hide);
  const firstCheck = after.findIndex(e => e.kind === "idb:tx-complete" && e.detail.kind === "revalidate");
  const delivered = after.findIndex(
    e =>
      (e.kind === "gate:release" && e.detail.kind === "revalidate") ||
      (e.kind === "idb:tx-complete" &&
        e.detail.kind === "revalidate" &&
        !after.some(h => h.kind === "gate:held" && h.detail.tx === e.detail.tx))
  );
  const writes = idbWrites(after);
  const early = delivered < 0 ? writes : writes.filter(w => after.indexOf(w) < delivered);
  return { hide, show, firstCheck, delivered, writesBeforeCheck: early, writesAfter: writes.length };
}

export const headRev = head => head && `${head.rev.n}:${head.rev.tab}`;
