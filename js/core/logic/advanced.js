// 고급(HoDoKu Hard)·전문가(HoDoKu Unfair) 해법 목록. 순서·점수는 HoDoKu 기본값.
import { emptyRectangle, fish, skyscraper, twoStringKite } from "./fish.js";
import { wWing, xyWing, xyzWing } from "./wings.js";
import { uniqueRectangle1, uniqueRectangle2 } from "./uniqueness.js";
import { simpleColors } from "./coloring.js";
import { chain } from "./chains.js";
import { alsXz } from "./als.js";

/** @type {ReadonlyArray<import("./index.js").Technique>} */
export const ADVANCED = Object.freeze([
  { id: "x-wing", name: "X-Wing", en: "X-Wing", tier: 3, score: 140, find: fish(2) },
  { id: "swordfish", name: "Swordfish", en: "Swordfish", tier: 3, score: 150, find: fish(3) },
  { id: "jellyfish", name: "Jellyfish", en: "Jellyfish", tier: 3, score: 160, find: fish(4) },
  { id: "skyscraper", name: "스카이스크래퍼", en: "Skyscraper", tier: 3, score: 130, find: skyscraper },
  { id: "two-string-kite", name: "투스트링 카이트", en: "2-String Kite", tier: 3, score: 150, find: twoStringKite },
  { id: "empty-rectangle", name: "빈 사각형", en: "Empty Rectangle", tier: 3, score: 120, find: emptyRectangle },
  { id: "w-wing", name: "W-Wing", en: "W-Wing", tier: 3, score: 150, find: wWing },
  { id: "xy-wing", name: "XY-Wing", en: "XY-Wing", tier: 3, score: 160, find: xyWing },
  { id: "xyz-wing", name: "XYZ-Wing", en: "XYZ-Wing", tier: 3, score: 180, find: xyzWing },
  {
    id: "unique-rectangle-1",
    name: "유니크 렉탱글 1형",
    en: "Unique Rectangle Type 1",
    tier: 3,
    score: 100,
    find: uniqueRectangle1,
  },
  {
    id: "unique-rectangle-2",
    name: "유니크 렉탱글 2형",
    en: "Unique Rectangle Type 2",
    tier: 3,
    score: 100,
    find: uniqueRectangle2,
  },
  { id: "simple-colors", name: "단순 색칠", en: "Simple Colors", tier: 3, score: 150, find: simpleColors },
  { id: "x-chain", name: "X-Chain", en: "X-Chain", tier: 4, score: 260, find: chain("x") },
  { id: "xy-chain", name: "XY-Chain", en: "XY-Chain", tier: 4, score: 260, find: chain("xy") },
  { id: "aic", name: "AIC", en: "Alternating Inference Chain", tier: 4, score: 280, find: chain("aic") },
  { id: "als-xz", name: "ALS-XZ", en: "ALS-XZ", tier: 4, score: 300, find: alsXz },
]);
