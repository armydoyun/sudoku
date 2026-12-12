// Separate from sudoku.storage, which still serializes transactions inside each legacy lease.
import { fail } from "./save-head.js";

export const TRANSITION_LOCK = "sudoku.saveAuthority";

/**
 * Hold a shared lease until the document stops cooperating. Revocation comes before lock release.
 * @param {LockManager | null} locks
 * @param {AbortSignal} [signal]
 */
export async function acquireLegacyLease(locks, signal) {
  if (!locks) fail("lock-unavailable");
  if (signal?.aborted) fail("cancelled");
  /** @type {{ signal: AbortSignal, close: () => void } | undefined} */
  let lease;
  /** @type {Promise<unknown>} */
  let released;
  /** @type {Promise<NonNullable<typeof lease>>} */
  const granted = new Promise((resolve, reject) => {
    released = locks
      .request(TRANSITION_LOCK, { mode: "shared", signal }, lock => {
        if (!lock) fail("lock-unavailable");
        if (signal?.aborted) fail("cancelled");
        return new Promise(release => {
          const revoked = new AbortController();
          const close = () => {
            revoked.abort();
            signal?.removeEventListener("abort", close);
            release(undefined);
          };
          signal?.addEventListener("abort", close, { once: true });
          lease = { signal: revoked.signal, close };
          resolve(lease);
        });
      })
      .catch(error => {
        lease?.close();
        reject(error);
      });
  });
  const leaseState = await granted;
  return {
    active: () => !leaseState.signal.aborted,
    signal: leaseState.signal,
    close() {
      leaseState.close();
      return released;
    },
  };
}
