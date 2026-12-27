// 공유 링크: 같은 판을 주소 하나로 주고받는다. 서버 없이 주소의 해시만 쓴다(tetri-sharp와 같은 방식).
//   #puzzle=<난이도>-<번호>   예: #puzzle=medium-12345
//   #daily=<날짜>              예: #daily=2026-12-03 (그날의 오늘의 퍼즐)
//   #grid=<81칸>               직접 입력한 퍼즐(0은 빈칸)
// 받은 쪽은 해시를 한 번만 꺼내 쓰고 주소에서 지운다(새로 고침해도 다시 들이지 않게).
import { isSeed } from "../core/game.js";
import { isDailyKey } from "../core/daily.js";
import { LEVELS } from "../core/difficulty.js";

/** @typedef {import("../core/generator.js").Level} Level */
/** @typedef {{ kind: "puzzle", seed: number, difficulty: Level } | { kind: "daily", key: string } | { kind: "grid", board: number[] }} SharedPuzzle */

/**
 * 판 → 해시
 * @param {{ seed: number, difficulty: Level, daily?: string | null, custom?: boolean, puzzle?: number[] }} game
 */
export const linkHash = ({ seed, difficulty, daily, custom, puzzle }) =>
  daily ? `#daily=${daily}` : custom && puzzle ? `#grid=${puzzle.join("")}` : `#puzzle=${difficulty}-${seed}`;

/**
 * 해시 → 판(모양이 틀리면 null)
 * @param {string} hash
 * @returns {SharedPuzzle | null}
 */
export const parseLink = hash => {
  const daily = /(?:^#|&)daily=([^&]*)/.exec(hash)?.[1];
  if (daily !== undefined) return isDailyKey(daily) ? { kind: "daily", key: daily } : null;
  const grid = /(?:^#|&)grid=([^&]*)/.exec(hash)?.[1];
  if (grid !== undefined) return /^[0-9]{81}$/.test(grid) ? { kind: "grid", board: [...grid].map(Number) } : null;
  const m = /(?:^#|&)puzzle=([a-z]+(?:-[a-z]+)?)-(\d{1,10})(?:&|$)/.exec(hash);
  if (!m) return null;
  const difficulty = /** @type {Level} */ (m[1]);
  const seed = Number(m[2]);
  if (!LEVELS.includes(difficulty) || !isSeed(seed)) return null;
  return { kind: "puzzle", seed, difficulty };
};

/**
 * 받은 링크 → 해시(다시 열 때의 식별자). 보관함·현재 칸에서 같은 판을 찾는 키와 같다
 * @param {SharedPuzzle} link
 */
export const sharedHash = link =>
  link.kind === "daily" ? `#daily=${link.key}` : link.kind === "grid" ? `#grid=${link.board.join("")}` : linkHash(link);

/** 이 페이지의 주소(해시 없이) + 해시 */
export const linkUrl = (/** @type {string} */ hash) => `${location.href.split("#")[0]}${hash}`;

/** 지금 주소에 아직 꺼내지 않은 공유 링크가 있는가 */
export const hasLink = () => /[#&](puzzle|daily|grid)=/.test(location.hash);

/**
 * 주소에 공유 링크가 있으면 꺼내고 주소에서 지운다
 * @returns {SharedPuzzle | null}
 */
export const takeLink = () => {
  if (!hasLink()) return null;
  const link = parseLink(location.hash);
  try {
    history.replaceState(history.state, "", location.pathname + location.search);
  } catch {
    /* file:// 등에서 막혀도 괜찮다 */
  }
  return link;
};

/** 받았지만 아직 열지 않은 링크를 이 탭에 남기는 sessionStorage 키(새로 고침해도 이어진다) */
const INCOMING_KEY = "sudoku.incoming";

/**
 * 이 탭에 남겨 둔 받은 링크(없거나 읽지 못하면 null)
 * @returns {SharedPuzzle | null}
 */
export const readIncoming = () => {
  try {
    return parseLink(sessionStorage.getItem(INCOMING_KEY) ?? "");
  } catch {
    return null;
  }
};

/** 받은 링크를 이 탭에 남기거나(null이면 지운다). 저장을 막은 브라우저에서도 현재 페이지에서는 받을 수 있다 @param {SharedPuzzle | null} link */
export const writeIncoming = link => {
  try {
    if (link) sessionStorage.setItem(INCOMING_KEY, sharedHash(link));
    else sessionStorage.removeItem(INCOMING_KEY);
  } catch {
    // 저장을 막은 브라우저에서도 현재 페이지에서는 받을 수 있다.
  }
};

/**
 * 공유하기: 휴대폰 등 공유 창이 있으면 그것으로, 없으면 글과 주소를 클립보드에 복사한다.
 * @param {{ title: string, text: string, url: string }} data
 * @returns {Promise<"shared" | "copied" | "cancelled" | "failed">}
 */
export const shareLink = async ({ title, text, url }) => {
  const coarse = matchMedia("(pointer: coarse)").matches;
  if (coarse && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, text, url });
      return "shared";
    } catch (e) {
      if (e instanceof DOMException && e.name === "AbortError") return "cancelled";
    }
  }
  try {
    await navigator.clipboard.writeText(`${text}\n${url}`);
    return "copied";
  } catch {
    return "failed";
  }
};

/**
 * 글을 클립보드에 복사한다. 실제로 복사됐을 때만 true(file:// 등에서 거부되면 false)
 * @param {string} text
 * @returns {Promise<boolean>}
 */
export const copyText = async text => {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
};
