// AICO-09 측정 도구(docs/AICO_09_BLUEPRINT.md). 시험이 아니고 CI에서 돌지 않는다. 실행할 때마다 토큰이 든다.
// node tools/aico-measure.mjs --sha <커밋> --out <폴더> [--arm A|B|AB] [--tasks ABC] [--reps 2] [--cap 6]
// 실행마다 커밋을 새 빈 폴더에 풀고(이력 없음) 읽기 전용 `claude -p`를 돌려 토큰·연 파일·도구 결과 크기를 적는다.
import { execFileSync, spawnSync } from "node:child_process";
import { appendFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";

const MODEL = "claude-sonnet-5-6";
const EFFORT = "high";
const RUN_BUDGET_USD = 1;

const FRAME = question => `이 저장소의 코드를 읽고 답해 주세요. 파일은 바꾸지 않습니다.

질문: ${question}

답은 20줄 안으로, (1) 담당 파일과 함수 (2) 지켜야 할 계약 (3) 바꾼다면 돌릴 최소 검사 파일 (4) 근거 위치를 적어 주세요.`;

// 정답 열쇠(항목마다 1점). 787c147의 코드에서 확인해 실행 전에 고정했다. 채점은 사람이 답을 읽고 한다.
export const TASKS = {
  A: {
    prompt: FRAME(
      "자동 후보 보기를 켰을 때 칸에 보이는 메모는 어디서 정해지고, 그 동작을 바꾸려면 무엇을 고쳐야 하나요?"
    ),
    key: [
      "js/core/game-candidates.js displayedNotes — 직접 정하지 않은 칸은 autoCandidates일 때 가능한 후보(legalCandidates)",
      "js/ui/game.js noteView — 편집·힌트·일시정지·완료 중에는 자동 후보를 끈다",
      "자동 후보 보기는 판 기록(notes·noteDefined)에 들어가지 않는다(K2)",
      "tests/unit/candidates.test.mjs",
    ],
  },
  B: {
    prompt: FRAME("힌트를 '적용'하면 판에 무엇이 어떻게 반영되나요?"),
    key: [
      "js/core/game.js applyHintStep — 후보 제거는 메모 의도에서 빼고(메모 없는 칸은 logicalCandidates를 먼저 적음) 확정은 숫자만",
      "js/ui/play-hint.js applyHint — 힌트 종류별 분기(틀린 숫자 지우기·메모 고치기·해법 적용)",
      "적용 전체가 되돌리기 한 번(K4)",
      "tests/unit/play-hint.test.mjs 또는 candidates·game·hint 시험",
    ],
  },
  C: {
    prompt: FRAME("같은 앱을 탭 두 개에 열었을 때, 두 탭이 함께 저장하지 못하게 무엇이 막나요?"),
    key: [
      "js/app/writer.js — 배타 잠금 sudoku.writer를 얻은 문서만 저장한다",
      "js/start.js — 잠금을 얻은 탭만 main.js를 조립하고, 다른 탭은 안내와 가져오기(steal)",
      "js/app/store.js transaction — 잠금 sudoku.storage 안에서 owns() 확인, 권한을 거두면 실패",
      "tests/browser/single-tab.test.mjs",
    ],
  },
};

const MAP_PATHS = ["docs/architecture", "docs/contracts", "docs/work", "docs/README.md"];

/** 커밋 하나를 이력 없는 새 저장소로 푼다. B군은 지도 문서와 AGENTS의 "문맥 탐색" 절을 뺀다 */
const prepare = (repo, sha, arm) => {
  const dir = mkdtempSync(path.join(tmpdir(), "m-"));
  const tar = execFileSync("git", ["-C", repo, "archive", sha], { maxBuffer: 1 << 28 });
  execFileSync("tar", ["-x", "-C", dir], { input: tar });
  if (arm === "B") {
    for (const p of MAP_PATHS) rmSync(path.join(dir, p), { recursive: true, force: true });
    const agents = path.join(dir, "AGENTS.md");
    const text = readFileSync(agents, "utf8");
    const cut = text.replace(/## 문맥 탐색[\s\S]*?(?=\n## )/, "");
    if (cut === text) throw new Error("AGENTS.md에서 문맥 탐색 절을 찾지 못함");
    writeFileSync(agents, cut);
  }
  const git = (...args) =>
    execFileSync("git", ["-C", dir, "-c", "user.name=m", "-c", "user.email=m@example.invalid", ...args]);
  git("init", "-q");
  git("add", "-A");
  git("commit", "-q", "-m", "snapshot");
  return dir;
};

/** 부모 세션의 식별 변수는 넘기지 않는다(자식이 이 세션에 섞이지 않게) */
const childEnv = () =>
  Object.fromEntries(
    Object.entries(process.env).filter(
      ([k]) =>
        !/^(CLAUDECODE|CLAUDE_EFFORT|CLAUDE_CODE_(SESSION_ID|REMOTE|CHILD|MESSAGING|SYNC|WORKER|USE_CCR|POST_FOR|INCLUDE_PARTIAL|ADDITIONAL))/.test(
          k
        )
    )
  );

/** stream-json 출력에서 토큰·도구 사용을 모은다 */
const summarize = stdout => {
  const events = stdout.split("\n").flatMap(line => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
  const result = events.find(e => e.type === "result");
  const calls = new Map();
  const read = { docs: 0, code: 0, search: 0, other: 0 };
  const files = [];
  let first = null;
  const responses = new Set();
  for (const e of events) {
    if (e.type === "assistant") {
      responses.add(e.message.id);
      const u = e.message.usage;
      first ??= u.input_tokens + u.cache_creation_input_tokens + u.cache_read_input_tokens;
      for (const c of e.message.content) if (c.type === "tool_use") calls.set(c.id, c);
    }
    if (e.type !== "user" || !Array.isArray(e.message.content)) continue;
    for (const c of e.message.content) {
      if (c.type !== "tool_result") continue;
      const call = calls.get(c.tool_use_id);
      const bytes = Buffer.byteLength(typeof c.content === "string" ? c.content : JSON.stringify(c.content));
      const file = call?.input?.file_path;
      if (call?.name === "Read" && file) {
        files.push(`${file.replace(/^.*?\/m-[^/]+\//, "")}:${bytes}`);
        read[file.endsWith(".md") ? "docs" : "code"] += bytes;
      } else read[call?.name === "Grep" || call?.name === "Glob" ? "search" : "other"] += bytes;
    }
  }
  if (!result) throw new Error("result 이벤트가 없음");
  const total = key => Object.values(result.modelUsage).reduce((sum, m) => sum + m[key], 0);
  return {
    subtype: result.subtype,
    isError: result.is_error,
    input: total("inputTokens"),
    cacheCreate: total("cacheCreationInputTokens"),
    cacheRead: total("cacheReadInputTokens"),
    output: total("outputTokens"),
    costUSD: result.total_cost_usd,
    responses: responses.size,
    firstRequest: first,
    ms: result.duration_ms,
    toolBytes: read,
    files,
    models: Object.keys(result.modelUsage),
    answer: result.result ?? "",
  };
};

const main = () => {
  const { values } = parseArgs({
    options: {
      sha: { type: "string" },
      out: { type: "string" },
      arm: { type: "string", default: "A" },
      tasks: { type: "string", default: "ABC" },
      reps: { type: "string", default: "1" },
      cap: { type: "string", default: "6" },
    },
  });
  if (!values.sha || !values.out) throw new Error("--sha와 --out이 필요함");
  const repo = execFileSync("git", ["rev-parse", "--show-toplevel"]).toString().trim();
  mkdirSync(values.out, { recursive: true });
  let spent = 0;
  for (let rep = 1; rep <= Number(values.reps); rep++) {
    for (const task of values.tasks) {
      for (const arm of rep % 2 ? [...values.arm] : [...values.arm].reverse()) {
        if (spent + RUN_BUDGET_USD > Number(values.cap)) {
          console.log(`총 상한 ${values.cap}달러에 닿아 멈춤(쓴 값 ${spent.toFixed(2)})`);
          return;
        }
        const dir = prepare(repo, values.sha, arm);
        const args = [
          ["-p", TASKS[task].prompt],
          ["--output-format", "stream-json", "--verbose"],
          ["--model", MODEL, "--effort", EFFORT],
          ["--max-budget-usd", String(RUN_BUDGET_USD)],
          ["--tools", "Read,Grep,Glob", "--allowedTools", "Read,Grep,Glob"],
          ["--strict-mcp-config", "--disable-slash-commands", "--no-session-persistence"],
          ["--setting-sources", "project"],
        ].flat();
        const run = spawnSync("claude", args, {
          cwd: dir,
          env: childEnv(),
          encoding: "utf8",
          maxBuffer: 1 << 28,
          timeout: 900_000,
        });
        rmSync(dir, { recursive: true, force: true });
        writeFileSync(path.join(values.out, `${task}-${arm}-${rep}.jsonl`), run.stdout ?? "");
        let row;
        try {
          row = { task, arm, rep, sha: values.sha, ...summarize(run.stdout ?? "") };
        } catch (error) {
          console.log(`${task}-${arm}-${rep} 실패: ${error.message} · ${(run.stderr ?? "").slice(0, 600)}`);
          process.exitCode = 1;
          return;
        }
        spent += row.costUSD;
        appendFileSync(path.join(values.out, "results.jsonl"), `${JSON.stringify(row)}\n`);
        const { answer, files, ...shown } = row;
        console.log(JSON.stringify({ ...shown, files: files.length, answerLines: answer.split("\n").length }));
      }
    }
  }
  console.log(`합계 비용(정가 환산) ${spent.toFixed(3)}달러`);
};

if (import.meta.url === `file://${process.argv[1]}`) main();
