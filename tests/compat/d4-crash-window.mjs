// Standalone diagnostic, not part of test:compat (no .test suffix). Measures how long after a confirmed
// first input a SIGKILL of the temporary Chromium still loses LS keys. It observes and records only:
// no product, protocol or expectation changes, and no DB deletion (see d4-crash.mjs for the second failure).
//
//   D4_WINDOW_OUT=crash-window.ndjson node --test tests/compat/d4-crash-window.mjs
//
// D4_WINDOW_MODE=idb|ls|both (default both), D4_WINDOW_REPS (default 3),
// D4_WINDOW_IDB / D4_WINDOW_LS: comma-separated delays in seconds (defaults below).
// Long waits run on the Node side (setTimeout), never as an in-page pause: Doc.eval times out at 30 s.
// Every sample appends one NDJSON line, including failed or excluded ones (excluded: true, stage, error).
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import { build, ENTRIES } from "../../tools/build.mjs";
import { nativeD4Suite } from "../browser/helpers/native-d4.mjs";
import {
  db,
  game,
  lsRaw,
  openProduct,
  pause,
  playAndSave,
  since,
  switchToIdb,
} from "../browser/helpers/native-d4-flow.mjs";

const G = "sudoku.saveTransition";
const M = "sudoku.saveAuthority";
const K = "sudoku.current";
const write = e => /^(ls:|idb:(put|add|delete|created))/.test(e.kind);
const list = (value, fallback) => (value ? value.split(",").map(Number) : fallback);
const MODE = process.env.D4_WINDOW_MODE ?? "both";
const REPS = Number(process.env.D4_WINDOW_REPS ?? 3);
const IDB_DELAYS = list(process.env.D4_WINDOW_IDB, [0, 7, 15, 35, 75, 150]);
const LS_DELAYS = list(process.env.D4_WINDOW_LS, [0, 7, 40, 75]);
const OUT = process.env.D4_WINDOW_OUT ?? null;

const d4 = nativeD4Suite("d4-crash-window");
// Current public build (LS only, no G/marker/DB) for the control group.
const publicDir = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-crash-window-public-"));
const publicHtml = fs.readFileSync(
  (await build({ outFile: path.join(publicDir, "index.html"), entry: ENTRIES.public })).outFile,
  "utf8"
);
fs.rmSync(publicDir, { recursive: true, force: true });
const lsSuite = nativeD4Suite("d4-crash-window-ls", { html: publicHtml });

const record = (t, rec) => {
  t.diagnostic("WINDOW " + JSON.stringify(rec));
  if (OUT) fs.appendFileSync(OUT, JSON.stringify(rec) + "\n");
};

/** Open the product in a new document identified by a fresh visit token, then read the start screen. */
async function start(run, seed, pathname) {
  const token = await seed.eval(() => crypto.randomUUID());
  await seed.leave("assign", pathname + "?visit=" + token);
  const doc = await run.doc(pathname);
  assert.equal(await doc.eval(() => new URL(location.href).searchParams.get("visit")), token, "visit token");
  await doc.eval(() => window.__until(() => ["hold", "menu"].includes(document.body.dataset.screen)));
  await pause(doc, 800);
  const state = await doc.eval(() => ({
    screen: document.body.dataset.screen,
    reason: document.querySelector("#start-panel")?.dataset.holdReason ?? null,
    continueVisible: !(document.querySelector("#continue-game")?.hidden ?? true),
  }));
  return { doc, state: { ...state, writes: (await since(doc, 0)).filter(write).map(e => e.kind) } };
}

/** Kill the browser `delay` seconds after the confirmation, relaunch on the same profile, read LS. */
async function killAndReopen(run, rec, confirmedAt, delay) {
  rec.stage = "wait";
  const target = confirmedAt + delay * 1000;
  if (target > Date.now()) await sleep(target - Date.now());
  rec.stage = "kill";
  rec.ms.kill = Date.now() - confirmedAt;
  run.process.kill("SIGKILL");
  await run.exited;
  rec.stage = "relaunch";
  await run.launch();
  const seed = await run.doc("/seed.html");
  const ls = await lsRaw(seed);
  const names = await seed.eval(async () => (await indexedDB.databases()).map(d => d.name));
  return { seed, ls, names };
}

const cellOf = (raw, cell) => (raw ? (JSON.parse(raw).board?.[cell] ?? null) : null);

if (MODE !== "ls")
  for (const delay of IDB_DELAYS)
    for (let rep = 1; rep <= REPS; rep++)
      test(`IDB: SIGKILL ${delay}s after confirmed first input, rep ${rep}`, async t => {
        const rec = { group: "idb", delay, rep, excluded: false, stage: "launch", ms: {} };
        try {
          const run = await d4.start(t);
          const raw = JSON.stringify(game(`window-${delay}-${rep}`));
          rec.stage = "seed";
          const legacy = await openProduct(run, { [K]: raw });
          await pause(legacy, 7000);
          rec.stage = "switch";
          const t0 = Date.now();
          const a = await switchToIdb(run, legacy);
          rec.ms.switch = Date.now() - t0;
          rec.stage = "input";
          const cell = await playAndSave(a);
          const before = await lsRaw(a);
          const confirmed = await db(a);
          const confirmedAt = Date.now();
          rec.ms.switchToConfirm = confirmedAt - t0;
          rec.cell = cell;
          rec.confirmed = {
            rev: confirmed.head.rev.n,
            headCell: JSON.parse(confirmed.head.raw[K]).board[cell],
            g: !!before[G],
            m: !!before[M],
            gEqualsM: before[G] === before[M],
            epochMatch: !!before[G] && JSON.parse(before[G]).epoch === confirmed.head.epoch,
            sourceIsSeed: confirmed.source.raw[K] === raw,
            lsCell: cellOf(before[K], cell),
          };
          // Preconditions of "confirmed first input". A miss excludes the sample (recorded, not counted).
          rec.stage = "precondition";
          assert.equal(rec.confirmed.headCell, "5");
          assert.ok(
            rec.confirmed.g && rec.confirmed.gEqualsM && rec.confirmed.epochMatch && rec.confirmed.sourceIsSeed
          );
          const { seed, ls, names } = await killAndReopen(run, rec, confirmedAt, delay);
          rec.stage = "observe";
          const disk = names.includes("sudoku.save") ? await db(seed) : null;
          rec.after = {
            g: !!ls[G],
            m: !!ls[M],
            gSame: ls[G] ? ls[G] === before[G] : null,
            mSame: ls[M] ? ls[M] === before[M] : null,
            seedRawSurvived: ls[K] === raw,
            lsCell: cellOf(ls[K], cell),
            names,
            headRev: disk?.head?.rev?.n ?? null,
            headCell: disk?.head ? JSON.parse(disk.head.raw[K]).board[cell] : null,
            headSame: disk ? JSON.stringify(disk.head) === JSON.stringify(confirmed.head) : null,
            sourceSame: disk ? JSON.stringify(disk.source) === JSON.stringify(confirmed.source) : null,
            intents: disk?.intents.map(i => i.state) ?? null,
          };
          rec.stage = "restart";
          const { doc, state } = await start(run, seed, "/peer.html");
          rec.restart = state;
          rec.restart.headAfterStart = (await db(doc)).head?.rev?.n ?? null;
          rec.stage = "done";
        } catch (error) {
          rec.excluded = true;
          rec.error = String(error?.message ?? error).slice(0, 400);
          throw error;
        } finally {
          record(t, rec);
        }
      });

if (MODE !== "idb")
  for (const delay of LS_DELAYS)
    for (let rep = 1; rep <= REPS; rep++)
      test(`LS control (public build): SIGKILL ${delay}s after input, rep ${rep}`, async t => {
        const rec = { group: "ls", delay, rep, excluded: false, stage: "launch", ms: {} };
        try {
          const run = await lsSuite.start(t);
          const raw = JSON.stringify(game(`window-ls-${delay}-${rep}`));
          rec.stage = "seed";
          const doc = await openProduct(run, { [K]: raw });
          // Same settling time as the IDB group gets before its switch.
          await pause(doc, 7000);
          rec.stage = "input";
          const cell = await playAndSave(doc);
          const before = await lsRaw(doc);
          const savedAt = Date.now();
          rec.cell = cell;
          rec.confirmed = {
            lsCell: cellOf(before[K], cell),
            g: !!before[G],
            m: !!before[M],
            names: await doc.eval(async () => (await indexedDB.databases()).map(d => d.name)),
          };
          rec.stage = "precondition";
          assert.equal(rec.confirmed.lsCell, "5");
          const { seed, ls, names } = await killAndReopen(run, rec, savedAt, delay);
          rec.stage = "observe";
          rec.after = {
            currentPresent: !!ls[K],
            seedRawSurvived: ls[K] === raw,
            lsCell: cellOf(ls[K], cell),
            inputSurvived: cellOf(ls[K], cell) === "5",
            names,
          };
          rec.stage = "restart";
          rec.restart = (await start(run, seed, "/peer.html")).state;
          rec.stage = "done";
        } catch (error) {
          rec.excluded = true;
          rec.error = String(error?.message ?? error).slice(0, 400);
          throw error;
        } finally {
          record(t, rec);
        }
      });
