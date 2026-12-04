// 해법 도감: 해법마다 한 줄 요약. 순수 JS. 자세한 원리는 docs/SOLVING_TECHNIQUES.md.
import { ALL_TECHNIQUES, HINT_ONLY_IDS } from "./logic/extended.js";

/** @type {Readonly<Record<string, string>>} */
export const SUMMARY = Object.freeze({
  "full-house": "줄이나 상자에 빈칸이 하나만 남으면, 빠진 숫자가 그 칸에 들어가요.",
  "naked-single": "같은 행·열·상자에 있는 숫자를 빼고 나면 한 칸에 숫자가 하나만 남아요.",
  "hidden-single": "한 줄이나 상자에서 어떤 숫자가 들어갈 수 있는 칸이 하나뿐이면 그 칸에 넣어요.",
  pointing: "상자 안 한 숫자의 자리가 모두 한 줄 위에 있으면, 그 줄의 상자 밖 칸에서 그 숫자를 지워요.",
  claiming: "줄 안 한 숫자의 자리가 모두 한 상자 안에 있으면, 그 상자의 다른 칸에서 그 숫자를 지워요.",
  "naked-pair": "한 단위의 두 칸에 후보가 같은 두 숫자뿐이면, 그 단위의 다른 칸에서 두 숫자를 지워요.",
  "naked-triple": "한 단위의 세 칸이 합쳐서 세 숫자만 가지면, 그 단위의 다른 칸에서 세 숫자를 지워요.",
  "hidden-pair": "두 숫자가 한 단위에서 같은 두 칸에만 들어가면, 그 두 칸의 다른 후보를 지워요.",
  "hidden-triple": "세 숫자가 한 단위에서 같은 세 칸에만 들어가면, 그 세 칸의 다른 후보를 지워요.",
  "naked-quad": "한 단위의 네 칸이 합쳐서 네 숫자만 가지면, 그 단위의 다른 칸에서 네 숫자를 지워요.",
  "hidden-quad": "네 숫자가 한 단위에서 같은 네 칸에만 들어가면, 그 네 칸의 다른 후보를 지워요.",
  "x-wing":
    "두 행에서 한 숫자의 자리가 같은 두 열에만 있으면, 그 두 열의 다른 칸에서 그 숫자를 지워요(행·열을 바꿔도 같아요).",
  swordfish: "세 줄에서 한 숫자의 자리가 같은 세 줄 안에만 있으면, 그 세 줄의 다른 칸에서 그 숫자를 지워요.",
  jellyfish: "네 줄에서 한 숫자의 자리가 같은 네 줄 안에만 있으면, 그 네 줄의 다른 칸에서 그 숫자를 지워요.",
  skyscraper: "한 숫자의 자리가 둘뿐인 두 줄이 한쪽 끝을 같은 줄에 두면, 반대쪽 두 끝 중 하나는 그 숫자예요.",
  "two-string-kite": "자리가 둘뿐인 행 하나와 열 하나가 한 상자에서 만나면, 반대쪽 두 끝 중 하나는 그 숫자예요.",
  "empty-rectangle":
    "상자 안 한 숫자의 자리가 십자 모양이면, 자리가 둘뿐인 줄과 이어 십자가 가리키는 칸에서 그 숫자를 지워요.",
  "w-wing": "후보가 같은 두 칸(xy)이 한 숫자의 강한 링크로 이어지면, 두 칸을 모두 보는 칸에서 다른 숫자를 지워요.",
  "xy-wing": "중심 xy와 날개 xz·yz가 있으면 두 날개 중 하나는 z예요. 두 날개를 모두 보는 칸에서 z를 지워요.",
  "xyz-wing": "중심 xyz와 날개 xz·yz가 있으면 세 칸 중 하나는 z예요. 세 칸을 모두 보는 칸에서 z를 지워요.",
  "unique-rectangle-1":
    "두 숫자만 가진 사각형 세 모서리가 있으면, 해가 둘이 되지 않게 넷째 모서리에서 두 숫자를 지워요.",
  "unique-rectangle-2": "사각형의 두 지붕에 같은 추가 후보 하나가 있으면, 두 지붕 중 하나는 그 숫자예요.",
  "simple-colors":
    "한 숫자의 강한 링크를 따라 두 색으로 칠하면, 두 색을 모두 보는 칸이나 모순인 색에서 그 숫자를 지워요.",
  "finned-x-wing": "X-Wing에 지느러미가 붙은 모양. 지느러미와 같은 상자에 있으면서 X-Wing이 지울 칸에서 지워요.",
  "sashimi-x-wing": "모서리 하나가 빠진 Finned X-Wing. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "finned-swordfish": "Swordfish에 지느러미가 붙은 모양. 지느러미와 같은 상자에 있는 덮개 칸에서 지워요.",
  "sashimi-swordfish": "모서리가 빠진 Finned Swordfish. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "finned-jellyfish": "Jellyfish에 지느러미가 붙은 모양. 지느러미와 같은 상자에 있는 덮개 칸에서 지워요.",
  "sashimi-jellyfish": "모서리가 빠진 Finned Jellyfish. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "bug-plus-one": "후보 셋인 칸 하나만 빼면 모든 빈칸이 후보 둘이면, 그 칸에는 세 번 나오는 숫자를 넣어요.",
  "unique-rectangle-3": "사각형 지붕의 추가 후보를 가상의 한 칸으로 보고, 같은 단위에서 네이키드 서브셋을 만들어요.",
  "unique-rectangle-4": "지붕의 한 숫자가 두 지붕에 잠겨 있으면, 해가 둘이 되지 않게 두 지붕에서 짝 숫자를 지워요.",
  "unique-rectangle-5": "대각 모서리들에 같은 추가 후보가 있으면 그중 하나는 그 숫자예요. 모두 보는 칸에서 지워요.",
  "unique-rectangle-6": "한 숫자가 사각형 두 행·두 열에서 모서리에만 있으면, 지붕 대각선에서 그 숫자를 지워요.",
  "hidden-rectangle":
    "모서리 하나가 두 숫자뿐이고 맞은편 행·열에서 한 숫자가 사각형에 묶이면, 맞은편 칸에서 짝 숫자를 지워요.",
  "x-chain": "한 숫자의 강한·약한 링크를 번갈아 이은 사슬. 양 끝 중 하나는 참이라 둘을 모두 보는 칸에서 지워요.",
  "xy-chain": "후보 둘인 칸들을 이은 사슬. 처음과 끝 숫자가 같으면 양 끝 중 하나는 그 숫자예요.",
  aic: "숫자와 칸을 섞어 강한·약한 링크를 번갈아 이은 사슬. 양 끝 후보 중 하나는 참이에요.",
  "als-xz": "칸보다 후보가 하나 많은 묶음(ALS) 둘이 숫자 x로 묶이면, 두 묶음의 z를 모두 보는 칸에서 z를 지워요.",
  "3d-medusa": "여러 숫자의 강한 링크를 두 색으로 칠해, 모순인 색이나 두 색과 모두 부딪히는 후보를 지워요.",
  "sue-de-coq": "줄과 상자가 겹친 칸을 두 단위의 묶음과 함께 세어, 각 묶음의 숫자를 그 단위의 다른 칸에서 지워요.",
  "grouped-aic": "같은 숫자의 후보 묶음을 한 노드로 쓰는 AIC. 양 끝을 모두 보는 후보를 지워요.",
  "continuous-loop":
    "강한·약한 링크가 닫힌 고리를 이루면, 약한 링크 양쪽 중 하나는 참이에요. 둘을 모두 보는 후보를 지워요.",
  "als-chain": "ALS 여러 개를 제한 공통 후보로 이은 사슬. 양 끝 묶음의 공통 숫자를 둘 다 보는 칸에서 지워요.",
});

/** 도감의 묶음: 등급 1~4, 그리고 힌트·마스터용 확장 해법 */
export const GLOSSARY_GROUPS = Object.freeze([
  { key: "1", name: "기초", ids: ALL_TECHNIQUES.filter(t => t.tier === 1 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id) },
  { key: "2", name: "중급", ids: ALL_TECHNIQUES.filter(t => t.tier === 2 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id) },
  { key: "3", name: "고급", ids: ALL_TECHNIQUES.filter(t => t.tier === 3 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id) },
  {
    key: "4",
    name: "전문가",
    ids: ALL_TECHNIQUES.filter(t => t.tier === 4 && !HINT_ONLY_IDS.has(t.id)).map(t => t.id),
  },
  { key: "extra", name: "확장(힌트·마스터)", ids: ALL_TECHNIQUES.filter(t => HINT_ONLY_IDS.has(t.id)).map(t => t.id) },
]);
