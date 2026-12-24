// 저장 탭 잠금(SAVE-02): 한 번에 한 탭만 저장한다. 설계 docs/SAVE_02_SINGLE_TAB_BLUEPRINT.md.
// 배타 잠금 sudoku.writer를 얻은 문서만 협력 store(writeLease·owns)를 만든다. 빼앗기면 lease를 거두고 되돌리지 않는다.
// 시작 파일(js/start.js)이 얻고 main.js가 읽는다. 얻지 않은 문서(Web Locks 없음 · 비공개 검증 build)는 지금처럼 저장한다.
import { newAttemptId } from "./attempt.js";
import { LOCK_NAME } from "./store.js";

export const WRITER_LOCK = "sudoku.writer";
/** 새로고침한 탭이 직전 문서의 반납을 기다리는 시간 */
export const WRITER_WAIT_MS = 1000;

const lease = new AbortController();
/** 잠금을 얻은 문서의 Web Locks와 자기 clientId @type {{ locks: LockManager, clientId: string } | null} */
let owner = null;
/** 지금 쥔 잠금을 놓는다 @type {(() => void) | null} */
let unlock = null;
/** 스스로 반납 중(pagehide) @type {Promise<unknown> | null} */
let releasing = null;

/**
 * @param {LockManager} locks @param {LockOptions} options
 * @returns {Promise<(() => void) | "busy" | "unsupported">} 얻으면 놓는 함수
 */
const hold = (locks, options) =>
  new Promise(resolve => {
    let granted = false;
    locks
      .request(WRITER_LOCK, options, () => {
        granted = true;
        return new Promise(done => resolve(() => done(undefined)));
      })
      .catch(error => {
        if (granted)
          lease.abort(); // 다른 탭이 가로챘다
        else resolve(error?.name === "AbortError" ? "busy" : "unsupported");
      });
  });

/** @param {LockManager} locks @param {boolean} steal */
const take = async (locks, steal) => {
  const limit = new AbortController();
  const timer = steal ? undefined : setTimeout(() => limit.abort(), WRITER_WAIT_MS);
  const got = await hold(locks, steal ? { steal: true } : { signal: limit.signal });
  clearTimeout(timer);
  if (typeof got !== "string") {
    unlock = got;
    // 장벽: 앞서 접수된 저장이 끝난 뒤에 읽는다
    await locks.request(LOCK_NAME, () => {}).catch(() => {});
  }
  return got;
};

/** 다른 문서가 가질 수 없는 이름의 잠금으로 이 문서의 clientId를 안다 @param {LockManager} locks */
const identify = locks => {
  const name = `${WRITER_LOCK}.${newAttemptId()}`;
  return locks.request(name, async () => (await locks.query()).held?.find(lock => lock.name === name)?.clientId);
};

/** 미리 렌더링 중인 문서는 화면에 나올 때까지 기다린다: 브라우저가 그때까지 잠금 요청을 미루므로 기다리는 시간이 먼저 끝난다 */
const activated = () =>
  new Promise(resolve => {
    if (/** @type {{ prerendering?: boolean }} */ (document).prerendering)
      document.addEventListener("prerenderingchange", resolve, { once: true });
    else resolve(undefined);
  });

/**
 * @param {{ steal?: boolean }} [options] steal: 사용자가 "여기서 이어 하기"를 눌렀다
 * @returns {Promise<"owner" | "busy" | "unsupported">}
 */
export const acquireWriter = async ({ steal = false } = {}) => {
  try {
    const locks = navigator.locks;
    if (!locks) return "unsupported";
    await activated();
    const got = await take(locks, steal);
    if (typeof got === "string") return got;
    const clientId = await identify(locks).catch(() => undefined);
    if (!clientId) {
      got();
      return "unsupported";
    }
    owner = { locks, clientId };
    return "owner";
  } catch {
    return "unsupported";
  }
};

/** 저장 탭이 접수한 저장이 끝날 때까지 기다린다(저장 잠금은 요청한 순서대로 잡힌다) */
export const settleWrites = async () => {
  await owner?.locks.request(LOCK_NAME, () => {}).catch(() => {});
};

/** 잠금을 얻은 문서의 권한 신호(빼앗기면 abort). 그 밖에는 null */
export const writerLease = () => (owner ? lease.signal : null);

/** 지금도 보유자가 이 문서인가 */
const owns = async () => {
  const { held = [] } = await /** @type {NonNullable<typeof owner>} */ (owner).locks.query();
  return held.some(lock => lock.name === WRITER_LOCK && lock.clientId === owner?.clientId);
};

/** createStore에 더할 협력 옵션 */
export const writerStore = () => (owner ? { writeLease: lease.signal, owns } : {});

/** 권한을 거두고 잠금을 놓는다. 되돌리지 않는다 */
export const loseWriter = () => {
  lease.abort();
  unlock?.();
  unlock = null;
};

/**
 * pagehide: 앞서 접수한 저장 뒤에 잠금만 놓는다(lease는 거두지 않는다 — 대기 중인 마지막 저장이 취소된다).
 * 저장 잠금에 두 번 줄을 서서, pagehide 다음의 visibilitychange에서 접수하는 저장까지 기다린다
 */
export const releaseWriter = () => {
  if (!owner || !unlock || releasing) return;
  const { locks } = owner;
  const done = unlock;
  const release = () => {
    if (unlock !== done) return;
    unlock = null;
    done();
  };
  releasing = locks
    .request(LOCK_NAME, () => {})
    .then(() => locks.request(LOCK_NAME, release))
    .catch(release);
};

/** 뒤로 가기로 돌아온 문서: 가로채지 않고 다시 얻는다 @returns {Promise<boolean>} 계속 쓸 수 있는가 */
export const reacquireWriter = async () => {
  if (!owner) return false;
  await releasing;
  releasing = null;
  if (lease.signal.aborted) return false;
  return typeof (await take(owner.locks, false)) !== "string";
};
