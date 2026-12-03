// 설치 아이콘 PNG 만들기: npm run icons → assets/brand/app-icon-192.png · app-icon-512.png · app-icons.json
// buildAppIcon()의 SVG를 Chromium으로 그대로 그린다. 표식(assets/brand/mark.svg)이나 바탕을 바꾸면 다시 돌린다
// (tests/unit/build.test.mjs가 app-icons.json의 표식과 지금 SVG를 비교한다).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import { APP_ICONS_SOURCE, APP_ICON_PNGS, appIconPng, buildAppIcon, shortHash } from "./build.mjs";
import { launchOptions } from "../tests/helpers/browser.mjs";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const svg = buildAppIcon();
const browser = await chromium.launch(launchOptions(chromium));
try {
  for (const size of APP_ICON_PNGS) {
    const page = await browser.newPage({ viewport: { width: size, height: size }, deviceScaleFactor: 1 });
    const html = `<!doctype html><style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`;
    await page.setContent(html);
    await page.screenshot({ path: path.join(ROOT, appIconPng(size)), omitBackground: false });
    await page.close();
  }
} finally {
  await browser.close();
}
fs.writeFileSync(path.join(ROOT, APP_ICONS_SOURCE), JSON.stringify({ svg: shortHash(svg) }, null, 2) + "\n", "utf8");
console.log(APP_ICON_PNGS.map(appIconPng).join(", "));
