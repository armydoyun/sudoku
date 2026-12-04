// 해법 도감: 해법마다 한 줄 요약과 이름의 뜻. 순수 JS. 자세한 원리는 docs/SOLVING_TECHNIQUES.md.
import { ALL_TECHNIQUES, HINT_ONLY_IDS } from "./logic/extended.js";

/** @type {Readonly<Record<string, string>>} 무엇을 보고 무엇을 하는가(같은 해법의 변형까지: 행·열을 바꾼 모양, 일부만 찬 모양) */
export const SUMMARY = Object.freeze({
  "full-house": "행·열·상자 중 한 곳에 빈칸이 하나만 남으면, 그 단위에서 빠진 숫자가 그 칸에 들어가요.",
  "naked-single": "같은 행·열·상자에 이미 있는 숫자를 모두 빼면 후보가 하나만 남는 칸이에요. 그 숫자를 넣어요.",
  "hidden-single": "한 행·열·상자에서 어떤 숫자가 갈 수 있는 칸이 하나뿐이면, 그 칸에 다른 후보가 있어도 그 숫자예요.",
  pointing:
    "상자 안 한 숫자의 자리(2~3칸)가 모두 한 행이나 한 열 위에 있으면, 그 줄의 상자 밖 칸에서 그 숫자를 지워요.",
  claiming: "행이나 열에서 한 숫자의 자리가 모두 한 상자 안에 있으면, 그 상자의 나머지 칸에서 그 숫자를 지워요.",
  "naked-pair": "한 단위의 두 칸이 똑같이 두 후보만 가지면 두 숫자는 이 두 칸 몫이에요. 단위의 다른 칸에서 지워요.",
  "naked-triple":
    "한 단위의 세 칸 후보를 합쳐 세 숫자뿐이면(칸마다 셋을 다 가질 필요는 없어요), 단위의 다른 칸에서 지워요.",
  "hidden-pair": "한 단위에서 두 숫자가 들어갈 칸이 똑같은 두 칸뿐이면, 그 두 칸의 다른 후보를 모두 지워요.",
  "hidden-triple":
    "한 단위에서 세 숫자의 자리를 합쳐 세 칸뿐이면(숫자마다 세 칸에 다 있을 필요는 없어요), 그 칸들의 다른 후보를 지워요.",
  "naked-quad":
    "한 단위의 네 칸 후보를 합쳐 네 숫자뿐이면(칸마다 넷을 다 가질 필요는 없어요), 단위의 다른 칸에서 지워요.",
  "hidden-quad": "한 단위에서 네 숫자의 자리를 합쳐 네 칸뿐이면, 그 네 칸의 다른 후보를 모두 지워요.",
  "x-wing": "두 행에서 한 숫자의 자리가 똑같은 두 열에만 있으면, 그 두 열의 나머지 칸에서 지워요. 행·열을 바꿔도 돼요.",
  swordfish:
    "세 행에서 한 숫자의 자리가 합쳐 세 열 안에만 있으면(행마다 2~3곳), 그 세 열의 나머지 칸에서 지워요. 행·열을 바꿔도 돼요.",
  jellyfish:
    "네 행에서 한 숫자의 자리가 합쳐 네 열 안에만 있으면(행마다 2~4곳), 그 네 열의 나머지 칸에서 지워요. 행·열을 바꿔도 돼요.",
  skyscraper:
    "자리가 둘뿐인 나란한 두 줄이 한쪽 끝을 같은 줄에 두면, 다른 두 끝 중 하나는 그 숫자예요. 두 끝을 다 보는 칸에서 지워요.",
  "two-string-kite":
    "자리가 둘뿐인 행과 열이 한쪽 끝을 같은 상자에 두면, 상자 밖 두 끝 중 하나는 그 숫자예요. 두 끝을 다 보는 칸에서 지워요.",
  "empty-rectangle":
    "상자 안 한 숫자의 자리가 한 행·한 열의 십자 위에만 있으면(일부만 차도 돼요), 자리가 둘뿐인 줄과 이어 그 숫자를 지워요.",
  "w-wing":
    "후보가 똑같이 xy인 두 칸을, x의 자리가 둘뿐인 줄의 두 끝이 하나씩 보면 두 칸 중 하나는 y예요. 둘 다 보는 칸에서 y를 지워요.",
  "xy-wing":
    "후보 xy인 중심 칸이 xz·yz인 두 날개를 보면, 두 날개 중 하나는 z예요. 두 날개를 모두 보는 칸에서 z를 지워요.",
  "xyz-wing":
    "후보 xyz인 중심 칸이 xz·yz인 두 날개를 보면, 세 칸 중 하나는 z예요. 세 칸을 모두 보는 칸에서만 z를 지워요.",
  "unique-rectangle-1":
    "두 행·두 열·두 상자에 걸친 사각형의 세 모서리가 같은 두 후보뿐이면, 넷째 모서리에서 그 두 숫자를 지워요.",
  "unique-rectangle-2":
    "사각형의 두 칸이 두 후보뿐이고 같은 줄의 나머지 두 칸(지붕)에 같은 추가 후보 하나가 있으면, 두 지붕을 다 보는 칸에서 지워요.",
  "simple-colors":
    "한 숫자의 강한 링크를 따라 칸을 두 색으로 번갈아 칠해요. 같은 색끼리 서로 보면 그 색을, 두 색을 다 보는 칸은 그 숫자를 지워요.",
  "finned-x-wing":
    "X-Wing 한 줄에 덮개 밖 후보(지느러미)가 한 상자 안에 붙은 모양. X-Wing이 지울 칸 중 지느러미 상자에 있는 칸에서만 지워요.",
  "sashimi-x-wing":
    "Finned X-Wing에서 지느러미 쪽 모서리 후보까지 빠진 모양. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "finned-swordfish":
    "Swordfish 한 줄에 덮개 밖 후보(지느러미)가 한 상자 안에 붙은 모양. 지느러미 상자에 있는 덮개 칸에서만 지워요.",
  "sashimi-swordfish":
    "Finned Swordfish에서 지느러미 쪽 모서리 후보까지 빠진 모양. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "finned-jellyfish":
    "Jellyfish 한 줄에 덮개 밖 후보(지느러미)가 한 상자 안에 붙은 모양. 지느러미 상자에 있는 덮개 칸에서만 지워요.",
  "sashimi-jellyfish":
    "Finned Jellyfish에서 지느러미 쪽 모서리 후보까지 빠진 모양. 지느러미와 같은 상자의 덮개 칸에서 지워요.",
  "bug-plus-one":
    "후보 셋인 칸 하나만 빼면 모든 빈칸이 후보 둘이면, 그 칸에는 자기 행·열·상자에서 세 번씩 나오는 후보를 넣어요.",
  "unique-rectangle-3":
    "사각형 같은 줄의 두 지붕이 가진 추가 후보를 한 칸처럼 보고, 같은 단위의 다른 칸과 네이키드 묶음을 만들어요.",
  "unique-rectangle-4":
    "사각형의 두 지붕이 함께 있는 단위에서 한 숫자가 지붕에만 있으면, 두 지붕에서 짝 숫자를 지워요.",
  "unique-rectangle-5":
    "사각형의 대각 두 칸이나 세 칸에 같은 추가 후보 하나가 있으면, 그 칸들을 모두 보는 칸에서 그 숫자를 지워요.",
  "unique-rectangle-6":
    "대각 두 칸만 두 후보뿐인 사각형에서 한 숫자가 두 행·두 열 모두 사각형 안에만 있으면, 다른 대각 두 칸에서 지워요.",
  "hidden-rectangle":
    "모서리 하나가 두 숫자뿐이고 맞은편 행·열에서 한 숫자가 사각형에 묶이면, 맞은편 칸에서 짝 숫자를 지워요.",
  "x-chain": "한 숫자의 강한·약한 링크를 번갈아 이은 사슬. 양 끝 중 하나는 참이라 둘을 모두 보는 칸에서 지워요.",
  "xy-chain": "후보 둘인 칸들을 이은 사슬. 처음과 끝 칸이 같은 숫자로 열리고 닫히면 양 끝 중 하나는 그 숫자예요.",
  aic: "숫자와 칸을 섞어 강한·약한 링크를 번갈아 이은 사슬. 양 끝 후보 중 하나는 참이라 둘과 모두 부딪히는 후보를 지워요.",
  "als-xz": "칸보다 후보가 하나 많은 묶음(ALS) 둘이 숫자 x로 묶이면, 두 묶음의 z 자리를 모두 보는 칸에서 z를 지워요.",
  "3d-medusa": "여러 숫자의 강한 링크를 두 색으로 칠해, 모순인 색이나 두 색과 모두 부딪히는 후보를 지워요.",
  "sue-de-coq": "줄과 상자가 겹친 칸을 두 단위의 묶음과 함께 세어, 각 묶음의 숫자를 그 단위의 다른 칸에서 지워요.",
  "grouped-aic": "같은 숫자의 후보 묶음을 한 노드로 쓰는 AIC. 양 끝을 모두 보는 후보를 지워요.",
  "continuous-loop":
    "강한·약한 링크가 끊김 없이 닫힌 고리면 약한 링크 양쪽 중 하나는 참이에요. 둘을 모두 보는 후보를 지워요.",
  "als-chain": "ALS 여러 개를 제한 공통 후보로 이은 사슬. 양 끝 묶음의 공통 숫자를 둘 다 보는 칸에서 지워요.",
});

/** @type {Readonly<Record<string, string>>} 이름의 뜻: 왜 그런 이름인지(외우기 쉽게) */
export const NAME_NOTE = Object.freeze({
  "full-house":
    "스도쿠에서는 행·열·상자를 '집(house)'이라고도 불러요. 집이 꽉 차고(full) 마지막 한 칸만 남은 상태예요.",
  "naked-single": "칸의 후보만 봐도 숫자 하나(single)가 그대로 드러나(naked) 보여서 '네이키드'예요.",
  "hidden-single": "칸에는 다른 후보도 섞여 있어 숫자 하나(single)가 숨어(hidden) 있어요. 단위 쪽에서 봐야 보여요.",
  pointing: "상자 안 후보들이 한 줄로 서서 상자 밖 같은 줄을 손가락처럼 가리켜요(point). 가리킨 곳에서 지워요.",
  claiming: "줄이 '이 숫자는 이 상자 안 내 칸 몫'이라고 차지해요(claim). 그래서 상자의 다른 칸은 그 숫자를 못 가져요.",
  "naked-pair": "두 칸(pair)의 후보만 봐도 두 숫자가 그대로 드러나(naked) 보이는 묶음이에요.",
  "naked-triple": "세 칸(triple)의 후보만 봐도 세 숫자가 그대로 드러나(naked) 보이는 묶음이에요.",
  "naked-quad": "네 칸(quad)의 후보만 봐도 네 숫자가 그대로 드러나(naked) 보이는 묶음이에요.",
  "hidden-pair": "두 숫자(pair)의 묶음이 다른 후보들 사이에 숨어(hidden) 있어요. 숫자의 자리를 세어야 보여요.",
  "hidden-triple": "세 숫자(triple)의 묶음이 다른 후보들 사이에 숨어(hidden) 있어요. 숫자의 자리를 세어야 보여요.",
  "hidden-quad": "네 숫자(quad)의 묶음이 다른 후보들 사이에 숨어(hidden) 있어요. 숫자의 자리를 세어야 보여요.",
  "x-wing": "네 모서리 칸을 대각선으로 이으면 X자가 돼요. X자 날개를 펼친 모양이라 X-Wing이에요.",
  swordfish: "X-Wing을 세 줄로 키운 모양에 황새치(swordfish)라는 별명이 붙었어요. 이런 모양을 묶어 '피시'라고 해요.",
  jellyfish: "피시를 네 줄로 키운 모양이에요. 줄이 많아지는 만큼 다리가 많은 해파리(jellyfish)로 외워요.",
  skyscraper:
    "같은 줄에 바닥을 둔 두 링크가 높이가 다른 두 빌딩(고층 건물)처럼 서 있어요. 꼭대기 둘 중 하나가 답이에요.",
  "two-string-kite":
    "상자에서 만나는 행·열의 두 링크가 연(kite)에 매단 줄(string) 두 가닥 같아요. 줄 끝 둘 중 하나가 답이에요.",
  "empty-rectangle":
    "후보가 십자 위에만 있으면 상자의 나머지 칸들은 그 숫자가 없는 빈(empty) 사각형(rectangle)이 돼요.",
  "w-wing":
    "XY-Wing처럼 같은 후보를 가진 두 날개(wing)를 쓰는 해법이에요. 날개–링크–날개를 이으면 W자처럼 꺾인다고 외워요.",
  "xy-wing": "중심이 후보 x·y를 가진 칸이고, 양쪽에 날개(wing) 두 칸을 펼친 모양이라 XY-Wing이에요.",
  "xyz-wing": "XY-Wing과 같은데 중심 칸이 날개의 z까지 x·y·z 세 후보를 가져서 XYZ-Wing이에요.",
  "unique-rectangle-1":
    "'해가 하나뿐(unique)'이라는 약속을 지키려고 쓰는 사각형(rectangle)이에요. 1~6형은 모양에 붙인 번호예요.",
  "unique-rectangle-2":
    "유니크 렉탱글(해가 하나라서 생기는 사각형)의 2형이에요. 두 후보뿐인 칸이 바닥, 추가 후보가 있는 칸이 지붕이에요.",
  "simple-colors": "한 숫자만 골라 두 색으로 칠하는 가장 단순한(simple) 색칠(colors)이에요.",
  "finned-x-wing": "물고기(X-Wing)에 덮개 밖으로 삐져나온 후보가 지느러미(fin)처럼 붙어 있어서 'Finned'예요.",
  "sashimi-x-wing": "생선회(sashimi)처럼 몸통 살 일부(모서리 후보)가 발려 나가고 지느러미만 남은 X-Wing이에요.",
  "finned-swordfish": "Swordfish에 덮개 밖 후보가 지느러미(fin)처럼 붙은 모양이라 'Finned'예요.",
  "sashimi-swordfish": "생선회(sashimi)처럼 모서리 후보가 발려 나가고 지느러미만 남은 Swordfish예요.",
  "finned-jellyfish": "Jellyfish에 덮개 밖 후보가 지느러미(fin)처럼 붙은 모양이라 'Finned'예요.",
  "sashimi-jellyfish": "생선회(sashimi)처럼 모서리 후보가 발려 나가고 지느러미만 남은 Jellyfish예요.",
  "bug-plus-one":
    "BUG는 '모든 칸이 후보 둘인 무덤(Bivalue Universal Grave)'이에요. 그 무덤에서 후보 하나(+1)가 더 있어 살아나요.",
  "unique-rectangle-3": "유니크 렉탱글 3형이에요. 지붕의 추가 후보를 가상의 한 칸으로 세어 네이키드 묶음을 만들어요.",
  "unique-rectangle-4": "유니크 렉탱글 4형이에요. 지붕 두 칸이 한 숫자를 붙잡고 있어서(잠김) 짝 숫자를 지워요.",
  "unique-rectangle-5":
    "유니크 렉탱글 5형이에요. 2형의 추가 후보가 같은 줄이 아니라 대각이나 세 칸에 흩어진 모양이에요.",
  "unique-rectangle-6": "유니크 렉탱글 6형이에요. 한 숫자가 X-Wing처럼 사각형 모서리에만 묶인 모양을 함께 써요.",
  "hidden-rectangle": "후보가 많아 겉으로는 잘 안 보이는, 숨은(hidden) 유니크 렉탱글이에요.",
  "x-chain": "피시(X-Wing)처럼 숫자 하나(X)만 따라가는 사슬(chain)이에요.",
  "xy-chain": "후보가 x·y 둘뿐인 칸들만 이어 가는 사슬(chain)이에요. XY-Wing을 길게 늘인 것과 같아요.",
  aic: "Alternating Inference Chain의 줄임말. 강한 추론과 약한 추론이 번갈아(alternating) 이어지는 사슬이에요.",
  "als-xz": "ALS는 '거의 잠긴 묶음(Almost Locked Set)'. 두 ALS를 잇는 숫자가 X, 지우는 숫자가 Z예요.",
  "3d-medusa": "색칠을 행·열에 숫자까지 더한 3차원(3D)으로 넓혀, 메두사의 뱀 머리카락처럼 사방으로 뻗어 가요.",
  "sue-de-coq": "이 해법을 처음 소개한 스도쿠 포럼 사용자의 별명에서 온 이름이에요. 사람 이름처럼 외워요.",
  "grouped-aic": "AIC의 한 노드를 후보 하나 대신 같은 숫자의 묶음(group)으로 쓰는 사슬이에요.",
  "continuous-loop":
    "사슬이 끊기지 않고(continuous) 처음으로 돌아와 고리(loop)를 이뤄요. 그래서 모든 약한 링크가 힘을 가져요.",
  "als-chain": "ALS(거의 잠긴 묶음) 여러 개를 사슬(chain)처럼 줄줄이 이은 해법이에요.",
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
