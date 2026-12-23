// npm run build       → deploy/index.html : HTML · CSS · JS를 모두 담은 한 파일짜리 배포본.
//                        file://로 더블클릭해 열어도 동작한다(인라인 classic script라 ES Module의 CORS 제한이 없다).
// npm run build:pages → deploy-pages/ : 위 파일 + 설치형 앱(PWA) 매니페스트·아이콘. GitHub Pages가 이 폴더를 올린다.
// npm run build:d4    → deploy-d4/index.html : 비공개 검증 build(SAVE-01D4). 진입점만 js/bundle-d4.js로 바꾼 같은 한 파일 형식.
//                        공개 Pages·CI 산출물로 올리지 않는다. 실제 사용자 자료와 다른 origin(localhost 등)에서만 연다.
import { build as esbuild, transform } from "esbuild";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const ICON = "assets/brand/mark.svg";
const ENTRY_TAG = '<script type="module" src="./js/bundle.js"></script>';
/** index.html의 스타일시트 링크(순서가 곧 우선순위) */
const STYLE_LINK = /[ \t]*<link rel="stylesheet" href="\.\/(css\/[\w-]+\.css)">\n?/g;
const ICON_ATTR = `href="./${ICON}"`;

/**
 * html 안의 needle을 정확히 한 번 바꾼다(없거나 여러 번이면 빌드를 멈춘다).
 * replacement는 함수로 넘겨 `$&` 같은 특수 패턴이 해석되지 않게 한다.
 */
export const replaceOnce = (html, needle, replacement, what) => {
  const at = html.indexOf(needle);
  if (at < 0 || html.indexOf(needle, at + 1) >= 0)
    throw new Error(`index.html에서 ${what}을(를) 한 번만 찾아야 합니다`);
  return html.slice(0, at) + replacement + html.slice(at + needle.length);
};

/** </script>·</style>가 인라인 코드 안에서 태그를 닫지 않게 */
const escapeClosing = (code, tag) => code.replace(new RegExp(`</${tag}`, "gi"), `<\\/${tag}`);

/** index.html이 링크한 스타일시트 경로들(나온 순서대로) */
export const cssHrefs = html => [...html.matchAll(STYLE_LINK)].map(m => m[1]);

/** 공개 진입점과 비공개 검증 진입점. 고르는 것은 build-time뿐이다(런타임 플래그 없음) */
export const ENTRIES = Object.freeze({ public: "js/bundle.js", d4: "js/bundle-d4.js" });
export const D4_OUT = path.join(ROOT, "deploy-d4", "index.html");

export const build = async ({ outFile = path.join(ROOT, "deploy", "index.html"), entry = ENTRIES.public } = {}) => {
  // 소스의 주석 줄과 태그 앞 들여쓰기만 줄인다. 인라인 스타일·스크립트는 나중에 붙인다.
  let html = fs
    .readFileSync(path.join(ROOT, "index.html"), "utf8")
    .replace(/^[ \t]*<!--[^\n]*-->[ \t]*\n/gm, "")
    .replace(/^[ \t]+(?=<)/gm, "");
  const sheets = cssHrefs(html);
  if (sheets.length === 0) throw new Error("index.html에 스타일시트 링크가 없습니다");
  const [bundle, styles] = await Promise.all([
    // 진입점 js/bundle.js(공개) 또는 js/bundle-d4.js(비공개 검증): 같은 스크립트가 페이지에서는 게임, Worker 안에서는 생성기(생성기를 두 벌 담지 않는다)
    esbuild({
      define: { "globalThis.__SUDOKU_BUNDLED__": "true" },
      entryPoints: [path.join(ROOT, entry)],
      bundle: true,
      format: "iife",
      minify: true,
      charset: "utf8",
      legalComments: "none",
      target: "es2020",
      write: false,
      logLevel: "silent",
    }),
    transform(sheets.map(f => fs.readFileSync(path.join(ROOT, f), "utf8")).join("\n"), {
      loader: "css",
      minify: true,
      charset: "utf8",
    }),
  ]);
  const js = bundle.outputFiles[0].text;
  const css = styles.code;
  const icon = `data:image/svg+xml;base64,${fs.readFileSync(path.join(ROOT, ICON)).toString("base64")}`;

  html = replaceOnce(html, ICON_ATTR, `href="${icon}"`, "탭 아이콘");
  // 첫 링크 자리에 합친 <style> 하나, 나머지 링크는 지운다
  let first = true;
  html = html.replace(STYLE_LINK, line => {
    if (!first) return "";
    first = false;
    return `${/^[ \t]*/.exec(line)?.[0] ?? ""}<style>${escapeClosing(css, "style")}</style>\n`;
  });
  // 본문 뒤에 두므로 DOM이 다 만들어진 다음에 실행된다(모듈 스크립트의 defer와 같은 순서)
  html = replaceOnce(html, ENTRY_TAG, `<script>${escapeClosing(js, "script")}</script>`, "진입 스크립트");

  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, html, "utf8");
  return { outFile, bytes: Buffer.byteLength(html), jsBytes: Buffer.byteLength(js), cssBytes: Buffer.byteLength(css) };
};

export const MANIFEST = Object.freeze({
  name: "Sudoku",
  short_name: "Sudoku",
  description: "브라우저에서 바로 하는 스도쿠",
  lang: "ko",
  start_url: "./",
  scope: "./",
  display: "standalone",
  background_color: "#141614",
  theme_color: "#141614",
  icons: [{ src: "icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any maskable" }],
});

/**
 * 설치 아이콘 PNG(안드로이드 Chrome은 SVG 아이콘만으로는 앱(WebAPK)을 제대로 만들지 못한다).
 * tools/app-icons.mjs가 buildAppIcon()을 그려 assets/brand/에 넣고, 그때의 SVG 표식을 APP_ICONS_SOURCE에 남긴다.
 * 테스트가 표식을 비교해 아이콘을 바꾸고 PNG를 다시 만들지 않으면 알린다.
 */
export const APP_ICON_PNGS = Object.freeze([192, 512]);
export const appIconPng = (/** @type {number} */ size) => `assets/brand/app-icon-${size}.png`;
export const APP_ICONS_SOURCE = "assets/brand/app-icons.json";

/** 설치 아이콘: 탭 표식을 어두운 바탕과 안전 영역(가운데 75%)에 놓는다 */
export const buildAppIcon = () => {
  const mark = fs
    .readFileSync(path.join(ROOT, ICON), "utf8")
    .replace(/<style>[\s\S]*?<\/style>/, "")
    .replace("<svg ", '<svg x="64" y="64" width="384" height="384" color="#d6ed84" ')
    .trim();
  return `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${MANIFEST.background_color}"/>
  ${mark}
</svg>\n`;
};

/** 내용이 바뀌면 바뀌는 짧은 표식(캐시 이름·아이콘 주소) */
export const shortHash = (/** @type {string | Buffer} */ content) =>
  crypto.createHash("sha256").update(content).digest("hex").slice(0, 12);

/**
 * GitHub Pages용: 한 파일 배포본 + manifest.webmanifest + icon.svg + sw.js + .nojekyll
 * 서비스 워커가 이 파일들을 저장해 두어 한 번 연 뒤에는 인터넷 없이도 열린다(설치형 앱).
 * 페이지·아이콘·매니페스트가 바뀌면 VERSION이 바뀌어 새 저장본을 받는다.
 */
export const buildPages = async ({ outDir = path.join(ROOT, "deploy-pages") } = {}) => {
  fs.rmSync(outDir, { recursive: true, force: true });
  const result = await build({ outFile: path.join(outDir, "index.html") });
  const html = replaceOnce(
    fs.readFileSync(result.outFile, "utf8"),
    "</head>",
    '  <link rel="manifest" href="./manifest.webmanifest">\n  </head>',
    "</head>"
  );
  fs.writeFileSync(result.outFile, html, "utf8");
  // 아이콘이 바뀌면 설치된 앱도 새로 받게 주소에 내용 표식을 붙인다
  const icon = buildAppIcon();
  const iconUrl = `icon.svg?v=${shortHash(icon)}`;
  // PNG 192·512: 안드로이드 Chrome의 설치(WebAPK)용. 512는 가장자리를 잘라 쓰는 마스크 아이콘으로도(표식은 가운데 75% 안)
  const pngs = APP_ICON_PNGS.map(size => {
    const bytes = fs.readFileSync(path.join(ROOT, appIconPng(size)));
    return { size, bytes, file: `icon-${size}.png`, src: `icon-${size}.png?v=${shortHash(bytes)}` };
  });
  const icons = [
    ...MANIFEST.icons.map(i => ({ ...i, src: iconUrl })),
    ...pngs.map(p => ({ src: p.src, sizes: `${p.size}x${p.size}`, type: "image/png", purpose: "any" })),
    ...pngs
      .filter(p => p.size === 512)
      .map(p => ({ src: p.src, sizes: `${p.size}x${p.size}`, type: "image/png", purpose: "maskable" })),
  ];
  const manifest = JSON.stringify({ ...MANIFEST, icons }, null, 2) + "\n";
  const version = shortHash(html + manifest + icon + pngs.map(p => p.src).join(""));
  fs.writeFileSync(path.join(outDir, "manifest.webmanifest"), manifest, "utf8");
  fs.writeFileSync(path.join(outDir, "icon.svg"), icon, "utf8");
  for (const p of pngs) fs.writeFileSync(path.join(outDir, p.file), p.bytes);
  const sw = fs
    .readFileSync(path.join(ROOT, "tools", "sw-template.js"), "utf8")
    .replace("__VERSION__", version)
    .replace("__APP_ICON__", iconUrl);
  if (sw.includes("__")) throw new Error("sw-template.js의 자리 표시가 남았습니다");
  fs.writeFileSync(path.join(outDir, "sw.js"), sw, "utf8");
  // Pages가 _로 시작하는 파일을 숨기지 않게(Jekyll 처리 끔)
  fs.writeFileSync(path.join(outDir, ".nojekyll"), "", "utf8");
  return { ...result, outDir, version, files: fs.readdirSync(outDir).sort() };
};

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const pages = process.argv.includes("--pages");
  const d4 = process.argv.includes("--d4");
  if (pages && d4) throw new Error("--pages와 --d4는 함께 쓸 수 없습니다(비공개 검증 build는 Pages로 내보내지 않는다)");
  const outArg = process.argv.find(a => a.startsWith("--out="));
  const result = pages
    ? await buildPages(outArg ? { outDir: path.resolve(outArg.slice(6)) } : undefined)
    : d4
      ? await build({ entry: ENTRIES.d4, outFile: outArg ? path.resolve(outArg.slice(6)) : D4_OUT })
      : await build(outArg ? { outFile: path.resolve(outArg.slice(6)) } : undefined);
  const kb = n => `${(n / 1024).toFixed(1)} KB`;
  console.log(
    `${path.relative(ROOT, result.outFile)}  ${kb(result.bytes)} (js ${kb(result.jsBytes)}, css ${kb(result.cssBytes)})`
  );
  if ("files" in result)
    console.log(`${path.relative(ROOT, result.outDir)}/  ${result.files.join(", ")} (sw ${result.version})`);
}
