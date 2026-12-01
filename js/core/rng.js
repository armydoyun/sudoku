// 시드 PRNG (mulberry32). 같은 시드면 같은 수열 → 같은 퍼즐.

/**
 * @param {number} seed 32비트 정수 시드
 * @returns {() => number} [0, 1) 난수를 돌려주는 함수
 */
export const createRng = seed => {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

/**
 * Fisher–Yates 섞기(원본을 바꾸지 않는다)
 * @template T
 * @param {readonly T[]} items
 * @param {() => number} rng
 * @returns {T[]}
 */
export const shuffle = (items, rng) => {
  const out = items.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};
