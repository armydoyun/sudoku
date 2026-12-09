// 검증 도구의 정리 경로(AICO-06D): 소스 서버 helper의 closeAll과 tools/css-baseline.mjs의 덤프 폴더 실패.
// 실제 브라우저·코퍼스를 띄우지 않는 가벼운 시험이다. 자원 하나의 종료 실패가 나머지 정리를 막거나 실패를 숨기지 않는지,
// 도구가 덤프 폴더를 못 만들면 원래 오류로 곧바로 끝나는지 본다.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { closeAll, startSourceServer } from "../helpers/source-server.mjs";

const ROOT = path.resolve(import.meta.dirname, "../..");

test("closeAll: 동기 예외·비동기 거부가 있어도 모든 자원을 닫고 실패를 순서대로 돌려준다", async () => {
  /** @type {string[]} */ const closed = [];
  const syncError = new Error("sync close");
  const asyncError = new Error("async close");
  const failures = await closeAll([
    {
      close: () => {
        closed.push("sync");
        throw syncError;
      },
    },
    undefined,
    {
      close: async () => {
        closed.push("async");
        throw asyncError;
      },
    },
    {
      close: async () => {
        closed.push("ok");
      },
    },
  ]);
  assert.deepEqual(closed, ["sync", "async", "ok"]);
  assert.deepEqual(failures, [syncError, asyncError]);
  assert.deepEqual(await closeAll([undefined, { close: async () => undefined }]), []);
});

test("closeAll: 앞 자원의 close가 동기적으로 던져도 실제 소스 서버는 닫힌다", async () => {
  const server = await startSourceServer(ROOT);
  const status = () =>
    new Promise(resolve => {
      http
        .get(`${server.origin}/index.html`, res => {
          res.resume();
          resolve(res.statusCode);
        })
        .on("error", error => resolve(/** @type {NodeJS.ErrnoException} */ (error).code));
    });
  try {
    assert.equal(await status(), 200);
    const failures = await closeAll([
      {
        close: () => {
          throw new Error("browser close");
        },
      },
      server,
    ]);
    assert.equal(failures.length, 1);
    assert.equal(await status(), "ECONNREFUSED");
  } finally {
    // 회귀로 서버가 남아도 시험이 멈추지 않고 실패로 끝나게 한다(이미 닫혔으면 거부를 무시)
    await server.close().catch(() => undefined);
  }
});

test("css-baseline --dump: 덤프 폴더를 만들 수 없으면 브라우저를 띄우지 않고 원래 오류와 종료 코드 1로 끝난다", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "verify-tools-"));
  try {
    const file = path.join(dir, "not-a-dir");
    fs.writeFileSync(file, "");
    const run = spawnSync(
      process.execPath,
      [path.join(ROOT, "tools/css-baseline.mjs"), "--browser", "--dump", path.join(file, "dump")],
      { encoding: "utf8", timeout: 30_000 }
    );
    assert.equal(run.error, undefined, "시간 안에 끝난다");
    assert.equal(run.status, 1);
    assert.match(run.stderr, /ENOTDIR/);
    assert.doesNotMatch(run.stdout, /^browser\.chromium:/m, "브라우저를 띄우기 전에 끝난다");
    assert.match(run.stdout, /^css\.minified: /m, "앞 단계 출력은 그대로");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
