// 힌트 설명 민감도 사례(AICO-05F F2). 실제 코퍼스 사례(tests/helpers/hint-explanation-corpus.mjs)의 입력을 한 가지씩 일부러 바꿔,
// 실제 판에서는 나오지 않아 기준 지문(hint-explanation.baseline.json)이 지키지 못하는 갈래(방어 문장·guard 실패·fallback·선택 바꾸기)에
// 공개 API로 닿게 한다. 모든 사례는 kind "synthetic"(실제 해법 사례로 세지 않는다)이고, 원래 실제 사례 id(from)와 변이 정의를 함께 남긴다.
// 기대값(tests/fixtures/hint-explanation.variants.json)은 기준 SHA(fee5c03)의 워크트리 코드로만 만든다 — 지금 구현의 출력을 정답으로 삼지 않는다.
// 변이는 결정적이다(난수 없음). 원래 사례 객체는 바꾸지 않는다(structuredClone 뒤 변경). 근거·검출력은 docs/AICO_05_RESULT.md.
import { CELL_UNITS, UNITS, bit } from "../../js/core/logic/grid.js";
import { fingerprint, frameCounts, snapshotCase } from "./hint-explanation-snapshot.mjs";

/**
 * @typedef {import("./hint-explanation-corpus.mjs").Case} Case
 * @typedef {Case["scene"]} Scene
 * @typedef {{ name: string, from: string, why: string, mutate: (scene: Scene, board: number[], find: (id: string) => Case) => void }} Variant
 */

/** 칸 밀기: (cell + 40) % 81 — 05E 변이 정의와 같다 */
const shift = (/** @type {number} */ cell) => (cell + 40) % 81;
/** 같은 상자의 첫 다른 칸 — 05E "모두 묶기"의 정의와 같다 */
const boxMate = (/** @type {number} */ cell) =>
  /** @type {number} */ (UNITS[CELL_UNITS[cell][2]].find(other => other !== cell));

/** @type {Variant[]} */
export const VARIANTS = [
  // 1. Wing·유일해 패턴
  {
    name: "w-wing/no-strong-unit",
    from: "practice/w-wing#0",
    why: "W-Wing 강한 링크의 근거 단위 없음(모든 후보 511): 자세히 빈 앞말·빈 단위·'그 단위', 요약 unitName(undefined) — 기준 554·556·562",
    mutate: scene => {
      scene.cands = scene.cands.map(() => 511);
    },
  },
  {
    name: "unique-rectangle-1/no-floor",
    from: "practice/unique-rectangle-1#0",
    why: "UR 바닥 없음(해법 칸 후보 511): rectangleIntro '다른 후보도 함께 있어요.' — 기준 636",
    mutate: scene => {
      for (const cell of scene.step.cells) scene.cands[cell] = 511;
    },
  },
  {
    name: "bug-plus-one/unequal-spots",
    from: "practice/bug-plus-one#0",
    why: "BUG+1 단위별 자리 수가 다름(행의 상자 밖 첫 칸에 그 숫자 후보를 더함): '1·2·…곳' 문장 — 기준 873",
    mutate: scene => {
      const [[cell, digit]] = scene.step.placements;
      const box = CELL_UNITS[cell][2];
      const extra = UNITS[CELL_UNITS[cell][0]].find(
        other => other !== cell && CELL_UNITS[other][2] !== box && !(scene.cands[other] & bit(digit))
      );
      if (extra === undefined) throw new Error("bug-plus-one/unequal-spots: 더할 칸이 없다");
      scene.cands[extra] |= bit(digit);
    },
  },
  // 2. 색칠·3D Medusa·ALS
  {
    name: "simple-colors/no-strong-unit",
    from: "practice/simple-colors#0",
    why: "단순 색칠 첫 강한 링크의 근거 단위 없음(모든 후보 511): 공용 strongReason '두 자리 중 하나에는…' — 기준 107",
    mutate: scene => {
      scene.cands = scene.cands.map(() => 511);
    },
  },
  {
    name: "simple-colors/wrap-without-clash",
    from: "practice/simple-colors#2",
    why: "단순 색칠 wrap인데 같은 그룹 충돌이 없음(반대 그룹 후보를 한 칸만 남김): step.detail fallback — 기준 968",
    mutate: scene => {
      const { step } = scene;
      const removed = new Set(step.eliminations.map(([cell]) => cell));
      step.eliminations = step.eliminations.filter(([cell]) => cell === step.eliminations[0][0]);
      step.visual.cands = step.visual.cands.filter(
        mark => mark.role !== "off" || !removed.has(mark.cell) || mark.cell === step.eliminations[0][0]
      );
    },
  },
  {
    name: "simple-colors/trap-without-witness",
    from: "practice/simple-colors#0",
    why: "단순 색칠 trap에서 한쪽 그룹의 증인 없음(제거 칸 밀기): colorTrap 장면 없음 — 기준 932",
    mutate: scene => {
      scene.step.eliminations = scene.step.eliminations.map(([cell, digit]) => [shift(cell), digit]);
    },
  },
  {
    name: "3d-medusa/roles-swapped",
    from: "practice/3d-medusa#1",
    why: "3D Medusa 색 역할 a↔b(거짓 그룹이 b): medusaGroups의 'b'·roleOf — 기준 993·997",
    mutate: scene => {
      for (const mark of scene.step.visual.cands)
        if (mark.role === "a" || mark.role === "b") mark.role = mark.role === "a" ? "b" : "a";
    },
  },
  {
    name: "3d-medusa/uncolored-node",
    from: "practice/3d-medusa#0",
    why: "3D Medusa 링크 노드에 색이 없음(a·b 지우기): roleOf '?? falseRole' — 기준 997",
    mutate: scene => {
      scene.step.visual.cands = scene.step.visual.cands.filter(mark => mark.role !== "a" && mark.role !== "b");
    },
  },
  {
    name: "3d-medusa/wrap-without-conflict",
    from: "practice/3d-medusa#1",
    why: "3D Medusa wrap인데 두 후보 충돌·빈칸이 없음(모든 후보 0): step.detail fallback — 기준 1038",
    mutate: scene => {
      scene.cands = scene.cands.map(() => 0);
    },
  },
  {
    name: "3d-medusa/same-cell-clash",
    from: "generated/3d-medusa@5",
    why: "같은 칸 두 후보 충돌 문장(거짓 그룹의 두 노드를 한 칸으로): conflictReason '한 칸(…)에' — 기준 909",
    mutate: scene => {
      const { step } = scene;
      const [link] = step.visual.links;
      step.visual.links = [
        { from: link.from, to: [link.from[0], link.from[1] === 9 ? 1 : link.from[1] + 1], strong: true },
        ...step.visual.links,
      ];
    },
  },
  {
    name: "als-xz/outside-unit",
    from: "practice/als-xz#0",
    why: "ALS 묶음의 칸이 한 단위에 있지 않음(묶음 A(역할 a)의 첫 칸 밀기): alsFrame 단위 없는 문장 — 기준 1078",
    mutate: scene => {
      const first = scene.step.visual.cells.find(mark => mark.role === "a");
      if (first) first.cell = shift(first.cell);
    },
  },
  {
    name: "als-xz/brief-guard-fails",
    from: "practice/als-xz#0",
    why: "ALS-XZ 요약 guard 실패(제한 공통 후보 x 없음 — digits를 제거 숫자 하나로) → briefAlsXz undefined → 뒤 분기 없이 SUMMARY",
    mutate: scene => {
      scene.step.digits = [scene.step.eliminations[0][1]];
    },
  },
  {
    name: "als-chain/brief-guard-to-chain",
    from: "practice/als-chain#0",
    why: "ALS 체인 요약 guard 실패(묶음 이름 지우기) + 실제 AIC(practice/aic#0)의 chain·links를 붙임 → 요약은 chain 분기, 자세히는 chain 분기",
    mutate: (scene, _board, find) => {
      const aic = find("practice/aic#0").scene.step;
      for (const mark of scene.step.visual.cells) delete mark.group;
      scene.step.chain = structuredClone(aic.chain);
      scene.step.visual.links = structuredClone(aic.visual.links);
    },
  },
  {
    name: "als-chain/no-als-links-with-chain",
    from: "practice/als-chain#0",
    why: "alsLinks 없음 + 실제 AIC의 chain을 붙임(자세히는 chain 분기라 던지지 않음): 요약 'alsLinks ?? []' 기본값 — 기준 2177",
    mutate: (scene, _board, find) => {
      const aic = find("practice/aic#0").scene.step;
      delete scene.step.alsLinks;
      scene.step.chain = structuredClone(aic.chain);
      scene.step.visual.links = structuredClone(aic.visual.links);
    },
  },
  // 3. 체인·묶음 노드·kite
  {
    name: "aic/no-link-unit",
    from: "practice/aic#0",
    why: "체인 링크의 근거 단위 없음(모든 후보 511): strongText·weakText fallback 문장 — 기준 1286·1295",
    mutate: scene => {
      scene.cands = scene.cands.map(() => 511);
    },
  },
  {
    name: "continuous-loop/all-grouped",
    from: "generated/continuous-loop@1",
    why: "연속 루프의 노드를 모두 묶음으로(각 노드 첫 칸에 같은 상자의 첫 다른 칸을 더함, 05E 정의): 묶음 약한 링크 focusLink null → 전체 faint — 기준 1486·1499",
    mutate: scene => {
      for (const node of scene.step.nodes ?? []) node.cells = [...node.cells, boxMate(node.cells[0])];
    },
  },
  {
    name: "grouped-aic/all-grouped-as-loop",
    from: "easter/024",
    why: "Easter Monster 묶음 AIC를 해법 id continuous-loop + 모두 묶기(05E 기록의 easter/024 id=continuous-loop): 묶음 약한 링크 faint",
    mutate: scene => {
      scene.step.technique = "continuous-loop";
      for (const node of scene.step.nodes ?? []) node.cells = [...node.cells, boxMate(node.cells[0])];
    },
  },
  {
    name: "skyscraper/shifted-chain",
    from: "practice/skyscraper#1",
    why: "kite 요약의 만나는 단위 없음(chain 칸 밀기): '한 단위' fallback — 기준 2097",
    mutate: scene => {
      scene.step.chain = (scene.step.chain ?? []).map(([cell, digit]) => [shift(cell), digit]);
    },
  },
  // 4. 강제 증명
  {
    name: "forcing-chain/no-units",
    from: "practice/forcing-chain#0",
    why: "니시오 싱글 장면의 근거 단위 없음(units 모두 null): singlesFrames ': single' — 기준 1601",
    mutate: scene => {
      const proof = /** @type {NonNullable<Scene["step"]["forcing"]>} */ (scene.step.forcing);
      proof.units = proof.units.map(() => null);
      scene.cands = scene.cands.map(() => 0);
    },
  },
  {
    name: "forcing-net/same-unit-contradiction",
    from: "practice/forcing-net#1",
    why: "단위 분기의 두 경우가 같은 모순(둘째 경우의 모순을 첫째의 복제로): splitOutcome 같은 모순 문장 — 기준 1676",
    mutate: scene => {
      const proof = /** @type {any} */ (scene.step.forcingNet);
      proof.split.branches[1].contradiction = structuredClone(proof.split.branches[0].contradiction);
    },
  },
  {
    name: "forcing-net/split-unit-zero",
    from: "easter/011",
    why: "칸 분기를 단위 분기로(split.unit 0, 05E 기록의 easter/011 분기 단위 0): explainNet 분기 근거가 choices[0]을 쓰는지 — 실제 사례에서는 두 선택의 근거가 같아 기준 지문이 못 잡는 선택",
    mutate: scene => {
      /** @type {any} */ (scene.step.forcingNet).split.unit = 0;
    },
  },
  {
    name: "forcing-net/no-split",
    from: "practice/forcing-net#0",
    why: "분기도 직접 모순도 없는 증명(split 지움): explainNet이 netChoices [](기준 1642)를 거친 뒤 proof.split.unit에서 던지는 기존 오류 계약 — 기준과 같은 오류",
    mutate: scene => {
      delete (/** @type {any} */ (scene.step.forcingNet).split);
    },
  },
  {
    name: "forcing-net/split-without-evidence",
    from: "practice/forcing-net#0",
    why: "분기 근거 없음(후보 0·units 모두 null): explainNet 분기 근거 '' — 기준 1716",
    mutate: scene => {
      const proof = /** @type {any} */ (scene.step.forcingNet);
      proof.units = proof.units.map(() => null);
      scene.cands = scene.cands.map(() => 0);
    },
  },
  // 5. SK 루프
  {
    name: "sk-loop/no-example",
    from: "practice/sk-loop#0",
    why: "SK 루프 제거 비움: 예시 없음 — skExample null, 자세히 예시 장면 [](빈 배열), 요약 끝 ''(빈 문자열) — 기준 1782·1846·2027",
    mutate: scene => {
      scene.step.eliminations = [];
      scene.step.visual.cands = scene.step.visual.cands.filter(mark => mark.role !== "off");
    },
  },
];

/**
 * 코퍼스 사례에서 민감도 사례를 만든다(원래 사례는 바꾸지 않는다).
 * @param {Case[]} corpus
 * @returns {(Case & { from: string, why: string })[]}
 */
export const buildVariants = corpus => {
  const byId = new Map(corpus.map(item => [item.id, item]));
  const find = (/** @type {string} */ id) => {
    const item = byId.get(id);
    if (!item) throw new Error(`민감도 사례의 원래 사례가 코퍼스에 없다: ${id}`);
    return item;
  };
  return VARIANTS.map(variant => {
    const origin = find(variant.from);
    const scene = structuredClone(origin.scene);
    const board = structuredClone(origin.board);
    variant.mutate(scene, board, find);
    return {
      id: `synthetic/variant/${variant.name}`,
      kind: /** @type {const} */ ("synthetic"),
      source: "variant",
      origin: `${variant.from} 변이`,
      technique: scene.step.technique,
      tags: [],
      scene,
      board,
      from: variant.from,
      why: variant.why,
    };
  });
};

/**
 * 민감도 사례의 지문(기준 지문과 같은 형식 "해법 종류 장면수 지문×7"). 입력이 바뀐 사례는 changed에 적는다.
 * @param {import("./hint-explanation-snapshot.mjs").ExplanationApi} api @param {Case[]} corpus @param {{ only?: string }} [options]
 */
export const computeVariantPrints = (api, corpus, { only } = {}) => {
  /** @type {Record<string, string>} */
  const cases = {};
  /** @type {string[]} */
  const changed = [];
  for (const item of buildVariants(corpus)) {
    if (only && !item.id.startsWith(only)) continue;
    const snap = snapshotCase(api, item);
    if (snap.inputChanged.length) changed.push(`${item.id}: ${snap.inputChanged.join(",")}`);
    cases[item.id] = `${item.technique} ${item.kind} ${frameCounts(snap)} ${fingerprint(snap)}`;
  }
  return { cases, changed };
};
