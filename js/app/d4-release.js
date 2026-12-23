// Only the temporary Pages entry supplies this policy. Permission applies to one
// online navigation, never to a document merely claimed after it started.
/** @param {string} build @param {boolean} enabled */
export function releaseCheck(build, enabled) {
  const scope = new URL("./", location.href).href;
  const sw = navigator.serviceWorker;
  const worker = sw?.controller;
  let invalid = !enabled || !worker || !isSecureContext || location.protocol === "file:";
  let first = true;
  const revoke = () => {
    invalid = true;
  };
  sw?.addEventListener("controllerchange", revoke);
  window.addEventListener("offline", revoke);
  window.addEventListener("pagehide", revoke);
  return async () => {
    if (invalid || !worker || !navigator.onLine) return false;
    const channel = new MessageChannel();
    let timer;
    try {
      const proof = async () => {
        const reg = await sw.getRegistration();
        const stable = () =>
          !invalid &&
          navigator.onLine &&
          reg?.scope === scope &&
          !reg.installing &&
          !reg.waiting &&
          reg.active === worker &&
          sw.controller === worker &&
          worker.state === "activated" &&
          worker.scriptURL === new URL("sw.js", scope).href;
        if (!stable()) return false;
        reg.addEventListener("updatefound", revoke);
        const reply = new Promise(resolve => {
          channel.port1.onmessage = event => resolve(event.data);
        });
        worker.postMessage({ type: "sudoku-release", first }, [channel.port2]);
        const data = await reply;
        return stable() && data?.scope === scope && data.build === build && data.floor === 3 && data.complete === true;
      };
      const valid = await Promise.race([
        proof(),
        new Promise(resolve => {
          timer = setTimeout(() => resolve(false), 3500);
        }),
      ]);
      first = false;
      if (!valid) revoke();
      return valid === true;
    } catch {
      revoke();
      return false;
    } finally {
      clearTimeout(timer);
      channel.port1.close();
    }
  };
}
