// 퍼즐 생성의 취소 상태: "지금 이 화면이 기다리는 판"을 가리키는 표시(token)와 만들고 있는 Worker 요청의 취소(AbortController)의 한 곳이다.
// 다른 판을 고르거나 메뉴로 가면 표시가 늘어나(next) 만들던 요청을 취소하고, 늦게 온 결과는 표시가 달라서 버려진다(wanted).
// await 앞뒤로 표시를 묻는 자리, 취소가 실패 알림이 되지 않게 하는 분기(isAbort), 화면 전환은 호출자(main)가 정한다 — 이 모듈은 화면을 모른다
// (요청 자체는 js/app/generate-client.js)

/**
 * 한 앱의 생성 취소 상태
 * @returns {{
 *   token: () => number,
 *   wanted: (token: number) => boolean,
 *   next: () => number,
 *   begin: () => number,
 *   signal: () => AbortSignal | undefined,
 * }}
 */
export const createGeneration = () => {
  /** 만들고 있는 퍼즐 표시: 메뉴로 나가거나 다른 판을 고르면 늘어나 늦게 온 결과를 버린다 */
  let generation = 0;
  /** 만들고 있는 판의 Worker 요청 취소(설계 §4-6): 다른 판을 고르거나 메뉴로 가면 계산도 멈춘다 @type {AbortController | null} */
  let making = null;

  /** 화면이 다른 판으로 넘어간다: 만들던 판의 요청을 취소하고 늦게 온 결과를 버린다. 새 표시를 돌려준다 */
  const next = () => {
    making?.abort();
    making = null;
    return ++generation;
  };

  return {
    /** 지금 표시(await 앞에서 잡아 두고 뒤에서 wanted로 묻는다) */
    token: () => generation,
    /** 잡아 둔 표시가 아직 쓸모 있는가(그 뒤 next·begin이 없었다) @param {number} token */
    wanted: token => token === generation,
    next,
    /** 새 판을 만들기 시작한다: next에 더해 이 판의 요청을 취소할 수 있게 한다. 새 표시를 돌려준다 */
    begin: () => {
      const token = next();
      making = new AbortController();
      return token;
    },
    /** 지금 만들고 있는 요청의 취소 신호(만들고 있지 않으면 undefined) */
    signal: () => making?.signal,
  };
};
