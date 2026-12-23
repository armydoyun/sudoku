// Never a deployment target. Materialize in memory from a private temporary tree.
import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { build, buildPages, replaceOnce } from "../../../tools/build.mjs";

const root = fileURLToPath(new URL("../../../", import.meta.url));
const digest = data => crypto.createHash("sha256").update(data).digest("base64");

export async function candidate(id, enabled) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sudoku-r3-"));
  try {
    const outDir = path.join(tmp, "pages");
    const { outFile } = await buildPages({ outDir });
    const files = Object.fromEntries(
      fs
        .readdirSync(outDir)
        .filter(file => !file.startsWith("."))
        .map(file => [file, fs.readFileSync(path.join(outDir, file))])
    );
    if (id === "public") return files;
    delete files["sw.js"];
    const worker = fs.readFileSync(path.join(root, "tools/sw-r3.js"), "utf8");
    const entry = path.join(tmp, "entry.js");
    const source = fs
      .readFileSync(path.join(root, "js/bundle-d4.js"), "utf8")
      .replaceAll('"./', '"' + path.join(root, "js") + "/");
    const inject = value => {
      const call = 'startD4(() => import("' + path.join(root, "js/main.js") + '"))';
      const body = replaceOnce(
        source,
        call,
        call.slice(0, -1) + ", releaseCheck(" + JSON.stringify(value) + "," + enabled + "))",
        "release"
      );
      fs.writeFileSync(entry, 'import {releaseCheck} from "' + path.join(root, "js/app/d4-release.js") + '";\n' + body);
      return build({ entry: path.relative(root, entry), outFile });
    };
    await inject(id);
    const buildId = digest(fs.readFileSync(outFile, "utf8") + worker + id);
    await inject(buildId);
    const html = fs
      .readFileSync(outFile, "utf8")
      .replace("</head>", '<link rel="manifest" href="./manifest.webmanifest"></head>');
    files["index.html"] = Buffer.from(html);
    const assets = Object.fromEntries(Object.entries(files).map(([file, bytes]) => [file, digest(bytes)]));
    files["sw.js"] = Buffer.from(
      replaceOnce(worker, 'JSON.parse("__RELEASE__")', JSON.stringify({ build: buildId, assets }), "release")
    );
    return files;
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}
