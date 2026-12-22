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

/** 같은 origin의 빈 시험대 문서(저장소 준비·잠금 쥐기 전용. 제품 코드를 싣지 않는다) */
export const LAB_PATH = "/lab.html";

/**
 * 파일 맨 위에서 한 번 부른다. before/after 훅을 등록하고, 준비된 뒤에 채워지는 값을 돌려준다.
 * 훅이 돌기 전에는 값이 없다(테스트 본문에서만 읽는다).
 * @param {string} name 임시 폴더 이름에 붙는 suite 이름
 * @param {{ entry?: string, lab?: boolean }} [options] entry: esbuild 진입점(기본 공개 js/bundle.js, 비공개 검증은 js/bundle-d4.js) ·
 *   lab: LAB_PATH에 빈 문서를 함께 제공한다(그 밖의 요청은 여전히 404)
 */
export const singleFileSuite = (name, { entry, lab = false } = {}) => {
  /** @type {{ dir: string, html: string, origin: string, browser: import("playwright").Browser, server: import("node:http").Server }} */
  const env = /** @type {never} */ ({});

  before(async () => {
    env.dir = fs.mkdtempSync(path.join(os.tmpdir(), `sudoku-${name}-`));
    const result = await build({ outFile: path.join(env.dir, "index.html"), ...(entry ? { entry } : {}) });
    env.html = fs.readFileSync(result.outFile, "utf8");
    env.server = http.createServer((req, res) => {
      const pathname = new URL(req.url ?? "/", "http://x").pathname;
      if (lab && pathname === LAB_PATH) {
        res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
        res.end("<!doctype html><title>lab</title>");
        return;
      }
      if (pathname !== "/index.html") {
        res.writeHead(404).end();
        return;
      }
      res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
      res.end(env.html);
    });
    await new Promise((resolve, reject) => {
      env.server.once("error", reject);
      env.server.listen(0, "127.0.0.1", resolve);
    });
    env.origin = `http://127.0.0.1:${/** @type {import("node:net").AddressInfo} */ (env.server.address()).port}`;
    env.browser = await chromium.launch(launchOptions(chromium));
  });

  // 시작 도중 실패해도 이미 만든 자원만 정리한다(없는 것은 건너뛴다). 한 단계가 실패해도 나머지 정리는 계속하고,
  // 오류는 모아서 마지막에 던진다. 서버가 완전히 닫힌 뒤에 임시 폴더를 지운다. before의 원래 오류는 건드리지 않는다.
  after(async () => {
    /** @type {unknown[]} */
    const errors = [];
    const attempt = async (/** @type {() => unknown} */ step) => {
      try {
        await step();
      } catch (error) {
        errors.push(error);
      }
    };
    await attempt(() => env.browser?.close());
    await attempt(
      () =>
        env.server &&
        new Promise((resolve, reject) => {
          const server = env.server;
          server.close(error =>
            error && /** @type {NodeJS.ErrnoException} */ (error).code !== "ERR_SERVER_NOT_RUNNING"
              ? reject(error)
              : resolve(undefined)
          );
          server.closeAllConnections();
        })
    );
    await attempt(() => env.dir && fs.rmSync(env.dir, { recursive: true, force: true }));
    if (errors.length === 1) throw errors[0];
    if (errors.length) throw new AggregateError(errors, "single-file suite 정리 실패");
  });

  return env;
};
