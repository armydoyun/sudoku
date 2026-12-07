// 한 파일짜리 배포본을 임시 폴더에 만들고, index.html 하나만 제공하는 서버에서 실제 Chromium으로 연다.
// suite(시험 파일)마다 임시 폴더·서버·브라우저를 따로 가진다 — 고정 포트·공유 경로·전역 싱글턴 없음(병렬 실행 안전).
// 다른 요청은 모두 404 → 번들이 외부 파일 없이 혼자 도는지 확인한다.
import { after, before } from "node:test";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { chromium } from "playwright";
import { build } from "../../../tools/build.mjs";
import { launchOptions } from "../../helpers/browser.mjs";

/**
 * 파일 맨 위에서 한 번 부른다. before/after 훅을 등록하고, 준비된 뒤에 채워지는 값을 돌려준다.
 * 훅이 돌기 전에는 값이 없다(테스트 본문에서만 읽는다).
 * @param {string} name 임시 폴더 이름에 붙는 suite 이름
 */
export const singleFileSuite = name => {
  /** @type {{ dir: string, html: string, origin: string, browser: import("playwright").Browser, server: import("node:http").Server }} */
  const env = /** @type {never} */ ({});

  before(async () => {
    env.dir = fs.mkdtempSync(path.join(os.tmpdir(), `sudoku-${name}-`));
    const result = await build({ outFile: path.join(env.dir, "index.html") });
    env.html = fs.readFileSync(result.outFile, "utf8");
    env.server = http.createServer((req, res) => {
      if (new URL(req.url ?? "/", "http://x").pathname !== "/index.html") {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(env.html);
    });
    await new Promise(resolve => env.server.listen(0, "127.0.0.1", resolve));
    env.origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (env.server.address()).port}`;
    env.browser = await chromium.launch(launchOptions(chromium));
  });

  // 시작 도중 실패해도 이미 만든 것만 정리한다(없는 자원은 건너뛴다). 원래 오류는 before가 그대로 던진다.
  after(async () => {
    await env.browser?.close();
    env.server?.close();
    if (env.dir) fs.rmSync(env.dir, { recursive: true, force: true });
  });

  return env;
};
