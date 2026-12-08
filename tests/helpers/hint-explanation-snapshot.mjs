// 힌트 설명 출력의 정규 직렬화·지문·차이 진단(AICO-05A, 설계서 docs/AICO_05_BLUEPRINT.md §4 05A A2).
// 정책(docs/AICO_05_CORPUS.md "직렬화 정책"):
//   - 객체 키는 삽입 순서 그대로(정렬하지 않는다). undefined 값은 {"$": "undefined"}로 남겨 "키 없음"과 구분한다.
//   - 배열 순서·빈 자리(hole), Map·Set 엔트리 삽입 순서, NaN·±Infinity·-0을 구분한다. 일반 객체가 아닌 값은 클래스 이름을 남긴다.
//   - 호출이 던지면 {"$throw": {name, message}}로 기록한다(오류도 계약이다).
//   - 참조: 출력 객체가 입력(scene·board)의 객체와 같은 참조이거나, 출력 안에서 같은 객체가 두 번 이상 나오면 그 경로를 aliases에 적는다.
//     내용은 매번 모두 적는다(별칭만 남기지 않는다) — 내용 비교와 참조 계약을 따로 본다.
import crypto from "node:crypto";
import { EXPERT_IDS, REF_CASES, buildCorpus } from "./hint-explanation-corpus.mjs";

/**
 * @typedef {{ inputs: Map<object, string>, seen: Map<object, string>, aliases: string[] }} Ctx
 * @typedef {{ explainStep: Function, explainStepForDetail: Function, isExpertTechnique: Function, collectGroups: Function, parseHintRefs: Function }} ExplanationApi
 */

/** 입력의 모든 객체·배열에 경로를 붙인다(출력이 입력을 그대로 가리키는지 보려고) */
const indexInputs = (
  /** @type {unknown} */ value,
  /** @type {string} */ path,
  /** @type {Map<object, string>} */ map
) => {
  if (!value || typeof value !== "object" || map.has(value)) return;
  map.set(value, path);
  if (value instanceof Map) {
    for (const [k, v] of value) indexInputs(v, `${path}.get(${String(k)})`, map);
    return;
  }
  for (const key of Object.keys(value)) indexInputs(/** @type {any} */ (value)[key], `${path}.${key}`, map);
};

/** @param {unknown} value @param {string} path @param {Ctx} ctx @returns {unknown} */
const encode = (value, path, ctx) => {
  if (value === undefined) return { $: "undefined" };
  if (value === null || typeof value === "string" || typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (Number.isNaN(value)) return { $num: "NaN" };
    if (!Number.isFinite(value)) return { $num: String(value) };
    if (Object.is(value, -0)) return { $num: "-0" };
    return value;
  }
  if (typeof value === "bigint") return { $bigint: String(value) };
  if (typeof value !== "object") return { $type: typeof value };
  const origin = ctx.inputs.get(value);
  if (origin) ctx.aliases.push(`${path} = input ${origin}`);
  const first = ctx.seen.get(value);
  if (first) ctx.aliases.push(`${path} = output ${first}`);
  else ctx.seen.set(value, path);
  if (Array.isArray(value)) {
    const out = [];
    for (let i = 0; i < value.length; i++)
      out.push(i in value ? encode(value[i], `${path}[${i}]`, ctx) : { $: "hole" });
    return out;
  }
  if (value instanceof Map)
    return {
      $map: [...value].map(([k, v], i) => [
        encode(k, `${path}#key${i}`, ctx),
        encode(v, `${path}.get(${String(k)})`, ctx),
      ]),
    };
  if (value instanceof Set) return { $set: [...value].map((v, i) => encode(v, `${path}#${i}`, ctx)) };
  const proto = Object.getPrototypeOf(value);
  /** @type {Record<string, unknown>} */
  const out = proto === Object.prototype || proto === null ? {} : { $class: proto?.constructor?.name ?? "?" };
  for (const key of Object.keys(value)) out[key] = encode(/** @type {any} */ (value)[key], `${path}.${key}`, ctx);
  return out;
};

/** 호출 결과(또는 던진 오류)를 정규 형태로 */
const run = (/** @type {() => unknown} */ call, /** @type {string} */ path, /** @type {Ctx} */ ctx) => {
  let result;
  try {
    result = call();
  } catch (error) {
    const e = /** @type {Error} */ (error);
    return { $throw: { name: e?.name ?? typeof e, message: e?.message ?? String(e) } };
  }
  return encode(result, path, ctx);
};

/** 입력 원문(변경 여부 확인용) */
export const inputText = (/** @type {unknown} */ scene, /** @type {unknown} */ board) =>
  JSON.stringify(encode({ scene, board }, "", { inputs: new Map(), seen: new Map(), aliases: [] }));

/** 장면 하나(설명 조각)마다 collectGroups·parseHintRefs(visual 있음·없음) */
const derived = (/** @type {ExplanationApi} */ api, /** @type {unknown} */ frames, /** @type {string} */ mode) => {
  if (!Array.isArray(frames)) return { groups: [], refs: [] };
  return {
    groups: frames.map((frame, i) => {
      const ctx = { inputs: new Map(), seen: new Map(), aliases: [] };
      indexInputs(frame.visual, "visual", ctx.inputs);
      return { value: run(() => api.collectGroups(frame.visual), `${mode}[${i}].groups`, ctx), aliases: ctx.aliases };
    }),
    refs: frames.map((frame, i) => {
      const ctx = { inputs: new Map(), seen: new Map(), aliases: [] };
      indexInputs(frame.visual, "visual", ctx.inputs);
      return {
        withVisual: run(() => api.parseHintRefs(frame.text, frame.visual), `${mode}[${i}].refs`, ctx),
        text: run(() => api.parseHintRefs(frame.text), `${mode}[${i}].refsText`, {
          inputs: new Map(),
          seen: new Map(),
          aliases: [],
        }),
        aliases: ctx.aliases,
      };
    }),
  };
};

/** 비교하는 부분(순서가 곧 지문 문자열의 순서) */
export const PARTS = /** @type {const} */ (["explainStep", "full", "brief", "default", "groups", "refs", "aliases"]);

/**
 * 한 사례의 모든 출력을 정규 형태로 만든다. 호출마다 새 입력 사본을 쓰지 않고 corpus가 만든 그 입력을 그대로 넘긴다(UI와 같다).
 * 호출 뒤 입력이 바뀌었으면 inputChanged에 적는다.
 * @param {ExplanationApi} api
 * @param {{ scene: { step: object, cands: number[] }, board: number[] }} item
 */
export const snapshotCase = (api, { scene, board }) => {
  const before = inputText(scene, board);
  /** @type {Record<string, unknown>} */
  const outputs = {};
  /** @type {Record<string, string[]>} */
  const aliases = {};
  /** @type {Record<string, unknown>} */
  const groups = {};
  /** @type {Record<string, unknown>} */
  const refs = {};
  /** @type {Array<[string, () => unknown]>} */
  const calls = [
    ["explainStep", () => api.explainStep(scene, board)],
    ["full", () => api.explainStepForDetail(scene, board, "full")],
    ["brief", () => api.explainStepForDetail(scene, board, "brief")],
    ["default", () => api.explainStepForDetail(scene, board)],
  ];
  /** @type {string[]} */
  const changed = [];
  for (const [mode, call] of calls) {
    const ctx = { inputs: new Map(), seen: new Map(), aliases: [] };
    indexInputs(scene, "scene", ctx.inputs);
    indexInputs(board, "board", ctx.inputs);
    /** @type {unknown} */
    let frames;
    try {
      frames = call();
      outputs[mode] = encode(frames, mode, ctx);
    } catch (error) {
      const e = /** @type {Error} */ (error);
      outputs[mode] = { $throw: { name: e?.name ?? typeof e, message: e?.message ?? String(e) } };
    }
    aliases[mode] = ctx.aliases;
    const d = derived(api, frames, mode);
    groups[mode] = d.groups;
    refs[mode] = d.refs;
    if (inputText(scene, board) !== before) changed.push(mode);
  }
  return {
    parts: { ...outputs, groups, refs, aliases },
    inputChanged: changed,
  };
};

export const digest = (/** @type {unknown} */ value) =>
  crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);

/** 사례 하나의 지문: 부분마다 SHA-256 앞 16자리, 공백으로 잇는다(PARTS 순서) */
export const fingerprint = (/** @type {{ parts: Record<string, unknown> }} */ snap) =>
  PARTS.map(part => digest(snap.parts[part])).join(" ");

/** 장면 수: explainStep·full·brief·default */
export const frameCounts = (/** @type {{ parts: Record<string, unknown> }} */ snap) =>
  ["explainStep", "full", "brief", "default"]
    .map(mode => (Array.isArray(snap.parts[mode]) ? /** @type {unknown[]} */ (snap.parts[mode]).length : "x"))
    .join(",");

/**
 * 두 정규 값의 첫 차이들(경로·기준·지금). 진단용: 경로는 모드[장면].visual.cands[3].role 처럼 읽힌다
 * @param {unknown} a @param {unknown} b @param {string} [path] @param {string[]} [out] @param {number} [limit]
 */
export const diffValues = (a, b, path = "", out = [], limit = 20) => {
  if (out.length >= limit) return out;
  if (JSON.stringify(a) === JSON.stringify(b)) return out;
  if (Array.isArray(a) && Array.isArray(b)) {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      if (i >= a.length) out.push(`${path}[${i}]: 기준 없음 · 지금 ${JSON.stringify(b[i])}`);
      else if (i >= b.length) out.push(`${path}[${i}]: 기준 ${JSON.stringify(a[i])} · 지금 없음`);
      else diffValues(a[i], b[i], `${path}[${i}]`, out, limit);
      if (out.length >= limit) break;
    }
    return out;
  }
  if (a && b && typeof a === "object" && typeof b === "object" && !Array.isArray(a) && !Array.isArray(b)) {
    const ka = Object.keys(a);
    const kb = Object.keys(b);
    if (ka.join("\u0000") !== kb.join("\u0000")) out.push(`${path}: 키(순서 포함) 기준 [${ka}] · 지금 [${kb}]`);
    for (const key of ka)
      if (key in b) diffValues(/** @type {any} */ (a)[key], /** @type {any} */ (b)[key], `${path}.${key}`, out, limit);
    return out;
  }
  out.push(`${path}: 기준 ${JSON.stringify(a)} · 지금 ${JSON.stringify(b)}`);
  return out;
};

/**
 * 참조 해석만 보는 사례: collectGroups(visual)·parseHintRefs(text, visual)·parseHintRefs(text).
 * 호출마다 입력(visual)이 그대로인지 보고, 바뀐 호출 이름을 changed에 쌓는다(반환값·지문은 그대로).
 * @param {ExplanationApi} api @param {{ text: string, visual: object }} item @param {string[]} [changed]
 */
export const snapshotRefCase = (api, { text, visual }, changed = []) => {
  const before = inputText(visual, text);
  const ctx = { inputs: new Map(), seen: new Map(), aliases: [] };
  indexInputs(visual, "visual", ctx.inputs);
  const watch = (/** @type {string} */ call, /** @type {unknown} */ result) => {
    if (inputText(visual, text) !== before) changed.push(call);
    return result;
  };
  return {
    groups: watch(
      "collectGroups",
      run(() => api.collectGroups(visual), "groups", ctx)
    ),
    withVisual: watch(
      "parseHintRefs(text, visual)",
      run(() => api.parseHintRefs(text, visual), "refs", ctx)
    ),
    text: watch(
      "parseHintRefs(text)",
      run(() => api.parseHintRefs(text), "refsText", { inputs: new Map(), seen: new Map(), aliases: [] })
    ),
    aliases: ctx.aliases,
  };
};

/**
 * 코퍼스 전체의 지문. cases 값: "해법 종류 장면수 지문×7"(PARTS 순서)
 * @param {ExplanationApi} api @param {{ only?: string }} [options]
 */
export const computePrints = (api, { only } = {}) => {
  const { cases, sources, merged } = buildCorpus();
  /** @type {Record<string, string>} */
  const out = {};
  /** @type {string[]} */
  const changed = [];
  for (const item of cases) {
    if (only && !item.id.startsWith(only)) continue;
    const snap = snapshotCase(api, item);
    if (snap.inputChanged.length) changed.push(`${item.id}: ${snap.inputChanged.join(",")}`);
    out[item.id] = `${item.technique} ${item.kind} ${frameCounts(snap)} ${fingerprint(snap)}`;
  }
  /** @type {Record<string, string>} */
  const refs = {};
  for (const item of REF_CASES) {
    if (only && !item.id.startsWith(only)) continue;
    /** @type {string[]} */
    const touched = [];
    refs[item.id] = digest(snapshotRefCase(api, item, touched));
    if (touched.length) changed.push(`${item.id}: ${touched.join(",")}`);
  }
  const expert = Object.fromEntries(EXPERT_IDS.map(id => [id, api.isExpertTechnique(id)]));
  return { cases: out, refs, expert, changed, sources, merged, corpus: cases };
};

/** 지문이 다를 때: 어느 부분(모드)이 다른지와 장면 수 @param {string} id @param {string} want @param {string} got */
export const explainMismatch = (id, want, got) => {
  const a = want.split(" ");
  const b = got.split(" ");
  const parts = PARTS.filter((_, i) => a[3 + i] !== b[3 + i]);
  const headA = a.slice(0, 3).join(" ");
  const headB = b.slice(0, 3).join(" ");
  return `${id} [${headA === headB ? headA : `${headA} → ${headB}`}]: 다른 부분 ${parts.join(", ") || "(해법·종류·장면 수)"}`;
};

/**
 * 기준에 있던 id 중 지금 목록에 없는 것. only가 있으면 그 접두로 시작하는 것만 본다. 도구 diff가 쓴다(check는 compareToBaseline).
 * @param {Iterable<string>} expected @param {Iterable<string>} current @param {string} [only]
 */
export const lostIds = (expected, current, only) => {
  const have = new Set(current);
  return [...expected].filter(id => (!only || id.startsWith(only)) && !have.has(id));
};

/**
 * 기준 지문(baseline)과 지금 지문(now)을 비교해 문제 목록을 만든다. 도구 check와 시험이 같은 계약을 쓴다.
 * 사라진 사례·참조 해석 사례도 문제로 센다(only가 있으면 그 접두로 시작하는 것만). only가 있으면 일치한 사례가 하나도 없을 때도 문제다.
 * @param {{ isExpertTechnique: Record<string, boolean>, refs: Record<string, string>, cases: Record<string, string> }} baseline
 * @param {{ cases: Record<string, string>, refs: Record<string, string>, expert: Record<string, boolean>, changed: string[] }} now
 * @param {string} [only]
 */
export const compareToBaseline = (baseline, now, only) => {
  /** @type {string[]} */
  const problems = [];
  if (only && !Object.keys(now.cases).length && !Object.keys(now.refs).length)
    problems.push(`--only ${only}: 일치하는 사례가 없다(0개를 비교한 것은 통과가 아니다)`);
  for (const [id, print] of Object.entries(now.cases)) {
    const want = baseline.cases[id];
    if (want === undefined) problems.push(`${id}: 기준에 없는 사례`);
    else if (want !== print) problems.push(explainMismatch(id, want, print));
  }
  // 국소 비교(--only)도 그 접두로 시작하는 기준 사례가 빠지면 잡는다(접두 밖 사례는 보지 않는다)
  for (const id of Object.keys(baseline.cases))
    if ((!only || id.startsWith(only)) && !(id in now.cases)) problems.push(`${id}: 코퍼스에서 사라진 사례`);
  for (const [id, print] of Object.entries(now.refs)) {
    if (baseline.refs[id] === undefined) problems.push(`${id}: 기준에 없는 참조 해석 사례`);
    else if (baseline.refs[id] !== print) problems.push(`${id}: 참조 해석 지문 ${baseline.refs[id]} → ${print}`);
  }
  for (const id of Object.keys(baseline.refs))
    if ((!only || id.startsWith(only)) && !(id in now.refs)) problems.push(`${id}: 코퍼스에서 사라진 참조 해석 사례`);
  if (JSON.stringify(baseline.isExpertTechnique) !== JSON.stringify(now.expert))
    problems.push("isExpertTechnique 결과가 다르다");
  problems.push(...now.changed.map(line => `입력 변경 ${line}`));
  return problems;
};
