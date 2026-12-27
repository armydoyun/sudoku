/* global document, window */
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { cpus, loadavg, release, totalmem } from "node:os";
import { parseArgs } from "node:util";
import { chromium, firefox } from "playwright";
import { readRecoveryFile } from "../js/app/save-recovery-format.js";
import { createGame, fillNotes, place, serializeGame, toggleNote } from "../js/core/game.js";
import { newSession } from "../js/core/quiz-session.js";
import { chooseTechnique, homeTab, openHomeRow, openSettings } from "../tests/browser/helpers/app.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";
import { startSourceServer } from "../tests/helpers/source-server.mjs";
import { installD2, routeD2 } from "./save-d2-trace.mjs";

const { values } = parseArgs({
  options: {
    profiles: { type: "string", default: "2,60,400" },
    engine: { type: "string", default: "chromium" },
    trials: { type: "string", default: "5" },
    "start-trial": { type: "string", default: "0" },
    "force-peer-click": { type: "boolean" },
    quick: { type: "boolean" },
    light: { type: "boolean" },
    actions: { type: "boolean" },
    boundaries: { type: "boolean" },
    throttle: { type: "string", default: "1" },
  },
});
const { quick, light, actions, boundaries } = values;
const trials = Number(values.trials);
const throttle = Number(values.throttle);
const startTrial = Number(values["start-trial"]);
assert.ok(Number.isInteger(startTrial) && startTrial >= 0);
assert.ok(Number.isInteger(trials) && trials > 0);
assert.ok(Number.isFinite(throttle) && throttle >= 1);
const profiles = values.profiles.split(",").map(Number);
assert.ok(profiles.every(n => Number.isInteger(n) && n >= 0));
const blankUrl = "/d2-seed";
const emit = row => console.log(JSON.stringify(row));
const utf8 = text => Buffer.byteLength(text);
const game = Object.assign(createGame(4242, "easy"), { attemptId: "product-bench" });
const [field, last] = game.puzzle.flatMap((digit, index) => (digit ? [] : [index]));
const digit = String(game.solution[field]);
const lastDigit = String(game.solution[last]);
game.board = game.solution.slice();
game.board[field] = game.board[last] = 0;
const current = JSON.stringify(serializeGame(game));
const keep = count =>
  Array.from({ length: count }, (_, i) => {
    const kept = Object.assign(createGame(2000 + i, "easy"), { attemptId: "bench-kept-" + i });
    fillNotes(kept);
    const open = kept.puzzle.flatMap((digit, index) => (digit ? [] : [index]));
    for (const index of open.slice(0, 25)) place(kept, index, kept.solution[index]);
    return serializeGame(kept);
  });
const large = keep(Math.max(...profiles));
const v3 = actions
  ? JSON.parse(await readFile(new URL("../tests/fixtures/storage-v3.json", import.meta.url), "utf8")).profiles.normal
  : {};
const { ["sudoku.current"]: _v3Current, ["sudoku.library"]: _v3Library, ...olderSlots } = v3;
const extended = Object.assign(createGame(4242, "easy"), { attemptId: "product-bench" });
if (actions) for (let i = 0; i < 9000; i++) toggleNote(extended, field, Number(digit));
extended.board = game.board.slice();
const fixture = count => {
  if (!count) return {};
  const library = large.slice(0, count);
  if (actions) library[0] = JSON.parse(_v3Library)[0];
  return {
    ...olderSlots,
    "sudoku.current": actions ? JSON.stringify(serializeGame(extended)) : current,
    "sudoku.library": JSON.stringify(actions ? [...library, { malformed: true }] : library),
    ...(actions
      ? {
          "sudoku.settings": JSON.stringify({ mistakeLimit: 3 }),
          "sudoku.tutorial.full-house": "{broken:",
          "sudoku.quiz": JSON.stringify(newSession("d2-quiz", "basic", 4242)),
        }
      : {}),
    ...(boundaries
      ? {
          "sudoku.current": JSON.stringify({ ...JSON.parse(current), mistakes: 2 }),
          "sudoku.settings": JSON.stringify({ mistakeLimit: 3, scheme: "light" }),
          "sudoku.records": JSON.stringify({
            levels: { easy: { best: 90000, wins: 2 } },
            streak: { current: 2, best: 2 },
          }),
        }
      : {}),
  };
};
assert.ok(["chromium", "firefox"].includes(values.engine));
assert.ok(values.engine === "chromium" || throttle === 1);
const engine = values.engine === "firefox" ? firefox : chromium;
const launch = values.engine === "firefox" ? { headless: true } : launchOptions(chromium);
const browser = await engine.launch(launch);
const server = await startSourceServer(new URL("../", import.meta.url).pathname);
const readSystem = path =>
  readFile(path, "utf8").then(
    text => text.trim(),
    () => null
  );
emit({
  kind: "environment",
  browser: browser.version(),
  node: process.version,
  os: await readSystem("/etc/os-release"),
  kernel: release(),
  cpu: cpus()[0]?.model,
  vcpus: cpus().length,
  memory: totalmem(),
  quota: await readSystem("/sys/fs/cgroup/cpu.max"),
  memoryLimit: await readSystem("/sys/fs/cgroup/memory.max"),
  cpuAtStart: await readSystem("/sys/fs/cgroup/cpu.stat"),
  loadAtStart: loadavg(),
  launch,
  options: values,
  puzzleSeed: 4242,
  keptSeeds: [2000, 2000 + large.length - 1],
});

const exitTraces = new WeakMap();
async function newPage(context) {
  const page = await context.newPage();
  page.setDefaultTimeout(6000);
  page.on("console", message => {
    const text = message.text();
    if (text.startsWith("d2-leaving ")) exitTraces.set(page, JSON.parse(text.slice("d2-leaving ".length)));
  });
  if (throttle > 1) {
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: throttle });
  }
  return page;
}

const ready = async page => {
  await page.waitForFunction(() => window.d2?.boot.ready);
  return page.evaluate(() => ({
    ...window.d2.boot,
    nav: performance.getEntriesByType("navigation")[0]?.domContentLoadedEventEnd,
    visible: document.visibilityState,
  }));
};

const arm = (page, name, leaving = false) =>
  page.evaluate(([name, leaving]) => window.d2.arm(name, leaving), [name, leaving]);
const left = page => {
  const result = exitTraces.get(page);
  exitTraces.delete(page);
  return result ?? null;
};
const finish = (page, options = {}) => page.evaluate(options => window.d2.finish(options), options);
const measure = async (page, name, action, wait = 0) => {
  await arm(page, name);
  try {
    await action();
  } catch (error) {
    return { ...(await finish(page, { wait })), error: String(error) };
  }
  return finish(page, { wait });
};
const click = (page, selector) => page.locator(selector).click();
const fieldClick = page => click(page, `.cell[data-index="${field}"]`);
const settings = (page, tone) =>
  page.locator(`#set-scheme button[data-value="${tone}"]`).click({ force: values["force-peer-click"] ?? false });
const board = page => page.evaluate(() => window.d2.store.read("sudoku.current").value?.board);
const basic = async (page, rows) => {
  await click(page, "#continue-game");
  await fieldClick(page);
  for (const key of [digit, "Delete"]) await measure(page, "warmup", () => page.keyboard.press(key));
  for (let i = 0; i < (quick ? 4 : 40); i++) {
    const key = i % 2 ? "Delete" : digit;
    const row = await measure(page, "input", () => page.keyboard.press(key));
    row.expected = i % 2 ? "0" : digit;
    row.observed = (await board(page))?.[field];
    rows.push(row);
  }
  for (let i = 0; i < (quick ? 2 : 6); i++) {
    const keys = Array.from({ length: 12 }, (_, j) => (j % 2 ? "Delete" : digit));
    const row = await measure(page, "burst", () => page.evaluate(keys => window.d2.synthetic(keys), keys));
    rows.push({ ...row, expected: "0", observed: (await board(page))?.[field] });
  }
  if (light) return;
  await click(page, "#note-mode");
  for (let i = 0; i < (quick ? 2 : 20); i++) {
    const row = await measure(page, "candidate", () => page.keyboard.press(digit));
    const note = await page.evaluate(field => window.d2.store.read("sudoku.current").value?.notes?.[field], field);
    rows.push({ ...row, expected: i % 2 ? false : true, observed: Boolean(note & (1 << (Number(digit) - 1))) });
  }
  await click(page, "#note-mode");
  for (let i = 0; i < (quick ? 2 : 20); i++) {
    rows.push(await measure(page, "undo", () => page.keyboard.press("Control+z")));
    rows.push(await measure(page, "redo", () => page.keyboard.press("Control+y")));
  }
  if (!quick) {
    const row = await measure(page, "paced-stream", async () => {
      for (let i = 0; i < 40; i++) await page.keyboard.press(i % 2 ? "Delete" : digit, { delay: 18 });
    });
    rows.push({ ...row, expected: "0", observed: (await board(page))?.[field] });
  }
};

const peerWork = async (context, page, rows) => {
  await click(page, "#go-home");
  await openSettings(page, "screen");
  const peer = await newPage(context);
  try {
    await peer.goto(server.origin);
    await ready(peer);
    await openSettings(peer, "screen");
    for (let i = 0; i < (quick ? 1 : 10); i++) {
      const tone = i % 2 ? "dark" : "light";
      const opposite = i % 2 ? "light" : "dark";
      const a = await measure(page, "peer-alternate", () => settings(page, tone));
      const b = await measure(peer, "peer-alternate", () => settings(peer, opposite));
      rows.push({ label: "peer-alternate-pair", a, b });
    }
    for (let i = 0; i < (quick ? 1 : 10); i++) {
      const tone = i % 2 ? "light" : "dark";
      const opposite = i % 2 ? "dark" : "light";
      const [a, b] = await Promise.all([
        measure(page, "peer-simultaneous", () => settings(page, tone)),
        measure(peer, "peer-simultaneous", () => settings(peer, opposite)),
      ]);
      rows.push({ label: "peer-simultaneous-pair", a, b });
    }
  } finally {
    await peer.close();
  }
  await page.keyboard.press("Escape");
};

const download = async (page, name, action, rows) => {
  const start = performance.now();
  const [file, row] = await Promise.all([
    page.waitForEvent("download").then(
      file => ({ file, eventMs: performance.now() - start }),
      error => ({ error: String(error) })
    ),
    measure(page, name, action),
  ]);
  const contents = file.file && (await readFile(await file.file.path(), "utf8"));
  const parsed = contents && JSON.parse(contents);
  const recovery = parsed?.format === "sudoku-recovery" && readRecoveryFile(contents);
  rows.push({
    ...row,
    downloadMs: file.eventMs,
    downloadError: file.error,
    fileBytes: contents ? utf8(contents) : undefined,
    format: parsed ? (parsed.format ?? parsed.version) : undefined,
    ...(name.startsWith("recovery")
      ? {
          fileValid: Boolean(recovery),
          memoryStatus: recovery?.memory?.status,
          observedHeadStatus: recovery?.observedHead?.status,
        }
      : {}),
  });
  return contents;
};

async function lifecycle(page, idb, rows) {
  await openSettings(page, "data");
  const backup = await download(page, "export", () => click(page, "#backup-export"), rows);
  await page.keyboard.press("Escape");
  await click(page, "#continue-game");
  await fieldClick(page);
  if (idb) await download(page, "recovery", () => page.evaluate(() => window.testRecoveryDownload()), rows);
  await measure(page, "setup-last", () => page.keyboard.press(digit));
  await click(page, `.cell[data-index="${last}"]`);
  rows.push(
    await measure(page, "complete", async () => {
      await page.keyboard.press(lastDigit);
      await page.locator("#result-card:not([hidden])").waitFor();
    })
  );
  rows.at(-1).credited = await page.evaluate(
    () => window.d2.store.read("sudoku.attempts").value?.done?.includes("product-bench") ?? false
  );
  await click(page, "#go-home");
  await openSettings(page, "data");
  await importBackup(page, rows, backup);
}

async function importBackup(page, rows, backup) {
  if (!backup) return;
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), click(page, "#backup-import")]);
  await chooser.setFiles({ name: "d2.json", mimeType: "application/json", buffer: Buffer.from(backup) });
  await click(page, "#backup-restore");
  await arm(page, "import", true);
  const start = performance.now();
  const [navigation] = await Promise.all([page.waitForEvent("framenavigated"), click(page, "#backup-restore")]);
  rows.push({
    label: "import-and-reopen",
    wallMs: performance.now() - start,
    url: navigation.url(),
    boot: await ready(page),
    leaving: left(page),
  });
}

async function actionMatrix(page, idb, rows) {
  const run = async (name, action, wait) => rows.push(await measure(page, name, action, wait));
  const pick = (name, selector, wait) => run(name, () => click(page, selector), wait);
  const keyboard = (name, key, wait) => run(name, () => page.keyboard.press(key), wait);
  await pick("ordinary-open", "#continue-game");
  await pick("selection", `.cell[data-index="${last}"]`, 720);
  await run("return-selection", () => fieldClick(page), 720);
  await pick("view-mode", "#note-mode", 720);
  await keyboard("candidate", digit);
  await pick("view-mode-off", "#note-mode", 720);
  await pick("color-mode", "#color-mode", 720);
  await keyboard("color", "1");
  await pick("color-mode-off", "#color-mode", 720);
  await pick("hint", "#hint", 850);
  await keyboard("close-hint", "Escape", 720);
  await pick("open-tools", "#open-play-tools");
  await run("checkpoint", () => page.getByRole("button", { name: "체크포인트 저장", exact: true }).click());
  await pick("open-tools", "#open-play-tools");
  await pick("automatic-candidates", "#auto-candidates");
  if (await page.locator("#play-tools[open]").count()) await page.keyboard.press("Escape");
  await pick("open-tools", "#open-play-tools");
  await pick("fill-notes", "#fill-all-notes");
  await run("hud-ticks", () => page.waitForTimeout(1050));
  await pick("pause", "#pause");
  await pick("resume", "#resume");
  await run("numeric-long-history", () => page.keyboard.press(digit));
  await run("repeat-same-digit", () => page.keyboard.press(digit));
  await arm(page, "native-pagehide", true);
  await page.reload();
  const boot = await ready(page);
  rows.push({ label: "native-pagehide-and-reopen", boot, leaving: left(page) });
  await click(page, "#continue-game");
  if (idb)
    await download(page, "recovery-long-history", () => page.evaluate(() => window.testRecoveryDownload()), rows);
  await run("menu-return", () => click(page, "#go-home"));
  await pick("library-open", "#open-library");
  const pin = page.locator("#library-list [data-pin]").first();
  const remove = page.locator("#library-list [data-delete]").first();
  await run("library-pin", () => pin.click());
  await run("library-delete", async () => {
    await remove.click();
    await remove.click();
  });
  await run("library-switch", async () => {
    await page.locator("#library-list [data-puzzle]").first().click();
    await page.locator("body[data-screen='play']").waitFor();
  });
  await pick("open-game-menu", "#open-game-menu");
  await pick("favorite", "#favorite-puzzle");
  if (await page.locator("#game-menu[open]").count()) await page.keyboard.press("Escape");
  await pick("open-game-menu", "#open-game-menu");
  await run("archive", async () => {
    await click(page, "#archive-puzzle");
    await page.locator("body[data-screen='menu']").waitFor();
  });
  await run("practice-switch", async () => {
    await chooseTechnique(page, "naked-single");
    await page.locator("body[data-screen='play']").waitFor();
  });
  await pick("menu-return", "#go-home");
  await openHomeRow(page, "#open-tutorial");
  await run("tutorial-switch", async () => {
    await page.locator("#tutorial [data-lesson]").first().click();
    await page.locator("body[data-screen='play']").waitFor();
  });
  await pick("menu-return", "#go-home");
  await openHomeRow(page, "#open-course");
  await run("course-switch", async () => {
    await page.locator("#course [data-stage='1']").click();
    await page.locator("body[data-screen='play']").waitFor();
  });
  const wrong = await page.evaluate(async () => {
    const { restoreGame } = await import("/js/core/game.js");
    const { LEVELS } = await import("/js/core/difficulty.js");
    const g = restoreGame(window.d2.store.read("sudoku.current").value, LEVELS);
    return g.puzzle
      .flatMap((given, index) => (given ? [] : [[index, String((g.solution[index] % 9) + 1)]]))
      .slice(0, 3);
  });
  for (const [i, [index, wrongDigit]] of wrong.entries()) {
    await click(page, `.cell[data-index="${index}"]`);
    await keyboard(i === 2 ? "failure" : "mistake", wrongDigit);
  }
  await pick("menu-return", "#go-home");
  await homeTab(page, "learn");
  await run("quiz-open", async () => {
    await click(page, "#open-quiz");
    await page.locator("#quiz .quiz-option").first().waitFor();
  });
  await run("quiz-answer", () => page.locator("#quiz .quiz-option").first().click());
  await pick("quiz-next", "#quiz-next");
  await page.keyboard.press("Escape");
  // The UI has no dedicated quiz-delete control. Exercise the explicit session request separately.
  await run("quiz-null-session", () => page.evaluate(() => window.d2.session.saveQuiz(null)));
  const same = () => page.evaluate(() => window.d2.session.saveSettings(window.d2.session.settings()));
  await run("copy-settings-session", same);
  await run("same-settings-session", same);
  await openSettings(page, "data");
  const backup = await download(page, "export-mixed", () => click(page, "#backup-export"), rows);
  await importBackup(page, rows, backup);
}

async function boundaryMatrix(page, rows) {
  await click(page, "#continue-game");
  await fieldClick(page);
  rows.push(
    await measure(page, "verified-failure", async () => {
      await page.keyboard.press(String((Number(digit) % 9) + 1));
      await page.locator("#result-card:not([hidden])").waitFor();
      assert.equal(await page.locator("#result-title").textContent(), "실수 3번");
    })
  );
  rows.at(-1).streak = await page.evaluate(() => window.d2.store.read("sudoku.records").value?.streak?.current);
  if (rows.at(-1).streak !== 0) rows.at(-1).error ??= "failure streak did not settle";
  await click(page, "#result-next");
  await fieldClick(page);
  rows.push(
    await measure(page, "synthetic-pagehide", () =>
      page.evaluate(() => window.dispatchEvent(new window.PageTransitionEvent("pagehide", { persisted: false })))
    )
  );
  await click(page, "#go-home");
  await chooseTechnique(page, "naked-single");
  await page.locator("body[data-screen='play']").waitFor();
  await page.locator(".cell:not(.is-given)").first().click();
  await click(page, "#color-mode");
  rows.push(await measure(page, "practice-color", () => page.keyboard.press("1")));
  await click(page, "#go-home");
  await openSettings(page, "data");
  const backup = await download(page, "export-for-import", () => click(page, "#backup-export"), rows);
  assert.ok(backup);
  await page.keyboard.press("Escape");
  await openSettings(page, "screen");
  await measure(page, "change-for-restore", () => settings(page, "dark"));
  await page.keyboard.press("Escape");
  rows.push(
    await measure(page, "direct-import", () =>
      page.evaluate(async backup => {
        const { readBackup } = await import("/js/core/backup.js");
        const { LEVELS } = await import("/js/core/difficulty.js");
        const { restoreBackup } = await import("/js/app/backup.js");
        const checked = readBackup(backup, LEVELS);
        if (!checked.ok || !(await restoreBackup(window.d2.store, checked.data)))
          throw new Error("direct import failed");
      }, backup)
    )
  );
}

let failures = 0;
try {
  for (let trial = startTrial; trial < startTrial + trials; trial++) {
    for (const count of profiles) {
      const raw = fixture(count);
      for (const idb of trial % 2 ? [true, false] : [false, true]) {
        const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
        const recorded = {
          kind: "trial",
          count,
          idb,
          trial,
          rawMapBytes: utf8(JSON.stringify(raw)),
          sourceBytes: Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, utf8(value)])),
          load: loadavg(),
          rows: [],
        };
        try {
          await context.route("**" + blankUrl, route =>
            route.fulfill({ contentType: "text/html", body: "<!doctype html>" })
          );
          await context.addInitScript(installD2, { bytes: !light, seedData: raw, blankUrl });
          await routeD2(context, idb);
          const page = await newPage(context);
          await page.goto(server.origin + blankUrl);
          await page.goto(server.origin);
          recorded.initial = await ready(page);
          assert.equal(recorded.initial.kind, "legacy");
          if (idb) {
            recorded.migration = await page.evaluate(async () => {
              const backup = window.testMigrationSource();
              const start = performance.now();
              const result = await window.testMigrateSave(backup);
              return { kind: result.kind, ms: performance.now() - start };
            });
            assert.equal(recorded.migration.kind, "migrated");
            await page.reload();
            recorded.activated = await ready(page);
            assert.equal(recorded.activated.kind, "idb");
          }
          const cdp = (light || actions) && values.engine === "chromium" ? await context.newCDPSession(page) : null;
          if (cdp) recorded.heapBefore = await cdp.send("Runtime.getHeapUsage");
          if (count && actions) await actionMatrix(page, idb, recorded.rows);
          else if (count && boundaries) await boundaryMatrix(page, recorded.rows);
          else if (count) {
            await basic(page, recorded.rows);
            if (!light) {
              await peerWork(context, page, recorded.rows);
              await lifecycle(page, idb, recorded.rows);
            }
          }
          if (cdp) recorded.heapAfter = await cdp.send("Runtime.getHeapUsage");
          const rawCurrent = () => page.evaluate(() => window.d2.store.text("sudoku.current"));
          const before = await rawCurrent();
          await page.reload();
          recorded.reopen = await ready(page);
          recorded.reopenedSameCurrent = (await rawCurrent()) === before;

          recorded.origin = await page.evaluate(() => window.navigator.storage.estimate());
          recorded.storage = await page.evaluate(() => {
            const store = window.d2.store;
            return {
              status: store.status,
              current: store.text("sudoku.current")?.length,
              library: store.read("sudoku.library").value?.length,
            };
          });
          assert.equal(recorded.reopen.kind, idb ? "idb" : "legacy");
          if (!idb) assert.equal(recorded.reopen.opens, 0);
        } catch (error) {
          failures++;
          recorded.error = String(error.stack ?? error);
        } finally {
          await context.close();
          emit(recorded);
        }
      }
    }
  }
} finally {
  await browser.close();
  await server.close();
  emit({ kind: "end", cpu: await readSystem("/sys/fs/cgroup/cpu.stat"), load: loadavg(), failures });
}
process.exitCode = failures ? 1 : 0;
