import { readFile } from "node:fs/promises";
import { gunzipSync } from "node:zlib";
import { parseArgs } from "node:util";

const round = n => Number(n.toFixed(2));
const dist = values => {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const n = sorted.length;
  if (!n) return { n };
  const at = p => round(sorted[Math.ceil(p * n) - 1]);
  return { n, p50: at(0.5), p95: at(0.95), p99: at(0.99), max: at(1) };
};
const count = (rows, name) => rows.filter(row => row.name === name).length;
const max = values => (values.length ? Math.max(...values) : undefined);
const sum = values => values.reduce((sum, value) => sum + value, 0);
const delta = (end, start) => (end === undefined || start === undefined ? undefined : end - start);

function metrics(row) {
  const { start, actionEnd, calls, tx, inputs, marks, writes: ls } = row;
  const writes = [...ls, ...tx.flatMap(item => item.writes)];
  const rw = tx.filter(item => item.mode === "readwrite");
  const commit = rw.filter(item =>
    item.writes.some(w => w.method === "put" && (w.state === "committed" || w.state === "noop" || w.key === "head"))
  );
  const firstCall = calls.length ? Math.min(...calls.map(call => call.at)) : undefined;
  const end = max(calls.map(call => call.end).filter(Number.isFinite));
  const clean = max(marks.filter(m => m.name === "status" && m.value === "clean").map(m => m.at));
  const storeEnd = max([end, clean].filter(Number.isFinite));
  const commitEnd = max([...ls.map(w => w.end), ...commit.map(item => item.end)].filter(Number.isFinite));
  const outcome = [...new Set(calls.flatMap(call => (call.result && call.result !== "ok" ? [call.result] : [])))];
  const outstanding = calls.map(call => calls.filter(x => x.at <= call.at && (x.end ?? Infinity) >= call.at).length);
  const quarter = Math.ceil(outstanding.length / 4);
  const lastObservation = Math.max(actionEnd, storeEnd ?? actionEnd);
  const longTaskOverlapMs = sum(
    (row.longTasks ?? []).map(([at, duration]) =>
      Math.max(0, Math.min(at + duration, lastObservation) - Math.max(start, at))
    )
  );
  const plans = marks.filter(m => m.name === "plan").map(m => m.value);
  const bytes = writes.map(w => w.bytes).filter(Number.isFinite);
  const inputStart = inputs[0]?.at;
  return {
    outcome,
    apiMs: delta(commitEnd, firstCall),
    acknowledgeMs: delta(storeEnd, commitEnd),
    settleMs: delta(storeEnd, inputStart ?? firstCall),
    drainMs: storeEnd === undefined ? undefined : Math.max(0, storeEnd - actionEnd),
    cleanupDrainMs: delta(
      max(
        rw
          .filter(item => item.writes.some(w => w.method === "delete"))
          .map(t => t.end)
          .filter(Number.isFinite)
      ),
      actionEnd
    ),
    request: calls.length,
    transaction: calls.filter(c => c.method === "transaction").length,
    register: count(marks, "register"),
    replaceActive: count(marks, "replace-active"),
    replaceWaiting: count(marks, "replace-waiting"),
    waitingAtRegistration: marks.filter(m => m.name === "register" && m.value.waiting).length,
    cancelRun: count(marks, "cancel-before-run"),
    cancelPlan: count(marks, "cancel-before-plan"),
    plan: plans.length,
    emptyPlan: plans.filter(p => !p.returned || !p.values.length).length,
    currentBytes: sum(
      plans
        .flatMap(p => p.values)
        .filter(([k]) => k === "sudoku.current")
        .map(([, b]) => b)
    ),
    discard: count(marks, "discard"),
    flush: count(marks, "flush"),
    peak: max(outstanding) ?? 0,
    earlyPeak: max(outstanding.slice(0, quarter)),
    latePeak: max(outstanding.slice(-quarter)),
    longTaskOverlapMs,
    rw: rw.length,
    ro: tx.length - rw.length,
    aborted: tx.filter(item => item.state === "abort").length,
    lsSet: ls.filter(w => w.method === "setItem").length,
    lsRemove: ls.filter(w => w.method === "removeItem").length,
    put: writes.filter(w => w.method === "put").length,
    del: writes.filter(w => w.method === "delete").length,
    prep: writes.filter(w => w.state === "pending").length,
    head: writes.filter(w => w.method === "put" && w.key === "head").length,
    receipt: writes.filter(w => w.state === "committed").length,
    noop: writes.filter(w => w.state === "noop").length,
    bytes: bytes.length ? sum(bytes) : undefined,
    headBytes: sum(writes.filter(w => w.key === "head").map(w => w.bytes ?? 0)),
    prepareBytes: sum(writes.filter(w => w.state === "pending").map(w => w.bytes ?? 0)),
    receiptBytes: sum(writes.filter(w => w.state === "committed" || w.state === "noop").map(w => w.bytes ?? 0)),
    serializeProbeMs: sum([...writes.map(w => w.probeMs ?? 0), ...plans.map(p => p.probeMs ?? 0)]),
    activeMs: delta(actionEnd, inputStart ?? start),
  };
}

const fields = [
  "apiMs",
  "acknowledgeMs",
  "settleMs",
  "drainMs",
  "cleanupDrainMs",
  "request",
  "transaction",
  "register",
  "replaceActive",
  "replaceWaiting",
  "waitingAtRegistration",
  "cancelRun",
  "cancelPlan",
  "plan",
  "emptyPlan",
  "currentBytes",
  "discard",
  "flush",
  "peak",
  "earlyPeak",
  "latePeak",
  "longTaskOverlapMs",
  "rw",
  "ro",
  "aborted",
  "lsSet",
  "lsRemove",
  "put",
  "del",
  "prep",
  "head",
  "receipt",
  "noop",
  "bytes",
  "headBytes",
  "prepareBytes",
  "receiptBytes",
  "serializeProbeMs",
  "activeMs",
];
const bad = row =>
  row.error ||
  row.downloadError ||
  ("expected" in row && row.expected !== row.observed) ||
  row.credited === false ||
  row.fileValid === false;
function summarize(rows) {
  const measured = rows.filter(row => row.calls);
  const values = measured.map(metrics);
  const input = measured.flatMap(row => row.inputs);
  const visible = input.filter(x => x.visible === "visible");
  const background = input.filter(x => x.visible !== "visible");
  const eventMetrics = events => ({
    handler: dist(events.map(x => x.end - x.at)),
    dispatchStart: dist(events.map(x => x.at - x.eventAt)),
    nextRAF: dist(events.map(x => delta(x.raf, x.eventAt))),
    frameGap: dist(events.map(x => delta(x.following, x.raf))),
    trusted: events.filter(x => x.trusted).length,
    missedRAF: events.filter(x => x.raf === undefined).length,
  });
  const tasks = measured.flatMap(row => row.longTasks ?? []);
  return {
    n: rows.length,
    failure: rows.filter(bad).length,
    pending: measured.filter(x => x.pending).length,
    nonClean: measured.filter(x => x.status !== "clean").length,
    background: measured.filter(x => x.visible !== "visible" || x.visibility?.some(v => v.value !== "visible")).length,
    resultErrors: values.flatMap(x => x.outcome).reduce((counts, x) => ({ ...counts, [x]: (counts[x] ?? 0) + 1 }), {}),
    visibleInput: eventMetrics(visible),
    backgroundInput: eventMetrics(background),
    longTaskDuration: dist(tasks.map(([, duration]) => duration)),
    downloadMs: dist(rows.map(x => x.downloadMs)),
    fileBytes: dist(rows.map(x => x.fileBytes)),
    importWallMs: dist(rows.map(x => x.wallMs)),
    metrics: Object.fromEntries(fields.map(key => [key, dist(values.map(v => v[key]))])),
    peerPairMs: dist(
      rows
        .filter(row => row.a && row.b)
        .map(row => max([metrics(row.a).settleMs, metrics(row.b).settleMs].filter(Number.isFinite)))
    ),
    unmeasuredPeer: rows.filter(row => row.a && row.b && (!metrics(row.a).request || !metrics(row.b).request)).length,
    beforeNavigation: rows.some(x => x.leaving)
      ? summarize(rows.flatMap(x => (x.leaving ? [x.leaving] : [])))
      : undefined,
  };
}

const { values, positionals } = parseArgs({ options: { pool: { type: "boolean" } }, allowPositionals: true });
const sources = await Promise.all(
  positionals.map(async path => {
    const raw = await readFile(path);
    return {
      filename: path.split("/").at(-1),
      parsed: (path.endsWith(".gz") ? gunzipSync(raw) : raw).toString().trim().split("\n").map(JSON.parse),
    };
  })
);
for (const batch of values.pool ? [sources] : sources.map(source => [source])) {
  // A restarted trial replaces an earlier copy of the same profile, authority and trial ordinal.
  const trials = [
    ...new Map(
      batch.flatMap(({ parsed }) =>
        parsed.filter(row => row.kind === "trial").map(row => [JSON.stringify([row.count, row.idb, row.trial]), row])
      )
    ).values(),
  ];
  const groups = [];
  for (const count of [...new Set(trials.map(t => t.count))]) {
    for (const idb of [false, true]) {
      const group = trials.filter(x => x.count === count && x.idb === idb);
      if (!group.length) continue;
      const rows = group.flatMap(x => x.rows);
      const operations = {};
      const kinds = new Map();
      for (const row of rows) {
        for (const entry of [row, row.a, row.b].filter(Boolean)) {
          if (!kinds.has(entry.label)) kinds.set(entry.label, []);
          kinds.get(entry.label).push(entry);
        }
      }
      for (const [label, same] of kinds) operations[label] = summarize(same);
      groups.push({
        count,
        idb,
        trials: group.length,
        errors: group.flatMap(x => (x.error ? [{ trial: x.trial, error: x.error }] : [])),
        sourceBytes: group[0]?.sourceBytes,
        startup: dist(group.map(x => x.initial?.ready)),
        activatedStartup: dist(group.map(x => x.activated?.ready)),
        first12Bytes: dist(
          group.flatMap(x =>
            x.rows
              .filter(r => r.label === "input")
              .slice(0, 12)
              .map(r => metrics(r).bytes)
          )
        ),
        trialInputP95: group.map(({ trial, rows }) => ({
          trial,
          ...dist(
            rows
              .filter(row => row.label === "input")
              .flatMap(row => row.inputs)
              .map(input => input.end - input.at)
          ),
        })),
        heapBefore: dist(group.map(x => x.heapBefore?.usedSize)),
        heapAfter: dist(group.map(x => x.heapAfter?.usedSize)),
        sameCurrentAfterReopen: group.map(x => x.reopenedSameCurrent),
        authority: dist(group.map(x => delta(x.activated?.authorityEnd, x.activated?.authorityStart))),
        migration: dist(group.map(x => x.migration?.ms)),
        reopen: dist(group.map(x => x.reopen?.ready)),
        usage: dist(group.map(x => x.origin?.usage)),
        opens: group.map(x => x.reopen?.opens),
        operations,
      });
    }
  }
  console.log(
    JSON.stringify({
      files: batch.map(x => x.filename),
      environments: batch.map(x => x.parsed[0]),
      groups,
      ends: batch.map(({ parsed }) => (parsed.at(-1)?.kind === "end" ? parsed.at(-1) : null)),
    })
  );
}
