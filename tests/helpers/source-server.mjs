// 소스 서버: 저장소 폴더를 있는 그대로(빌드 없이) 내려 주는 최소 정적 서버. `npx serve .`로 보는 개발 화면(index.html·hint-preview.html)과 같다.
// 시험(browser/source-pages)과 tools/css-baseline.mjs가 함께 쓴다. 요청마다 응답 상태를 requests에 남겨 404·실패를 확인한다.
// 저장소 폴더 밖·점으로 시작하는 파일(.git 등)·알 수 없는 확장자는 404.
import fs from "node:fs";
import http from "node:http";
import path from "node:path";

const TYPES = /** @type {Record<string, string>} */ ({
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".webmanifest": "application/manifest+json",
});

/**
 * @param {string} root 내려 줄 저장소 폴더
 * @returns {Promise<{ origin: string, requests: { path: string, status: number }[], close: () => Promise<void> }>}
 */
export const startSourceServer = async root => {
  const base = path.resolve(root);
  /** @type {{ path: string, status: number }[]} */
  const requests = [];
  const server = http.createServer((req, res) => {
    const pathname = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
    const name = pathname === "/" ? "/index.html" : pathname;
    const file = path.join(base, name);
    const type = TYPES[path.extname(file)];
    const hidden = name.split("/").some(part => part.startsWith("."));
    const ok = file.startsWith(base + path.sep) && !hidden && type && fs.existsSync(file) && fs.statSync(file).isFile();
    requests.push({ path: pathname, status: ok ? 200 : 404 });
    if (!ok) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, { "Content-Type": type });
    res.end(fs.readFileSync(file));
  });
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", () => resolve(undefined));
  });
  const { port } = /** @type {import("node:net").AddressInfo} */ (server.address());
  return {
    origin: `http://127.0.0.1:${port}`,
    requests,
    close: () =>
      new Promise((resolve, reject) => {
        server.closeAllConnections();
        server.close(error => (error ? reject(error) : resolve(undefined)));
      }),
  };
};

/**
 * 여러 자원(브라우저·서버)을 모두 닫는다. 하나의 종료가 실패해도 나머지를 반드시 닫고, 실패한 종료는 숨기지 않고 돌려준다.
 * 실패는 비동기 거부뿐 아니라 `close()`가 동기적으로 던진 예외도 같다(async 함수로 감싸 거부로 바꾼다).
 * @param {(({ close: () => Promise<unknown> }) | undefined)[]} resources 없는 항목은 건너뛴다
 * @returns {Promise<unknown[]>} 종료에 실패한 이유들(없으면 빈 배열)
 */
export const closeAll = async resources => {
  const results = await Promise.allSettled(resources.map(async r => r?.close()));
  return results.filter(r => r.status === "rejected").map(r => /** @type {PromiseRejectedResult} */ (r).reason);
};
