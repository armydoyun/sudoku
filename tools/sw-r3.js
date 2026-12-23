// Temporary R3 build only. Each release (including rollback) has a unique ID.
// Only this install can remove its own uncommitted cache. Never sweep old scopes.
const { build, assets } = JSON.parse("__RELEASE__");
const scope = self.registration.scope;
const prefix = `sudoku-r3:${scope}:`;
const cacheName = prefix + build;
const seal = new URL(".activated", scope).href;
const navigations = new Set();
const index = "index.html";

async function verified(file, response) {
  if (!response || response.status !== 200 || response.redirected) throw Error("missing asset");
  if (file === index && !/^text\/html\b/i.test(response.headers.get("content-type"))) throw Error("not HTML");
  const bytes = await crypto.subtle.digest("SHA-256", await response.clone().arrayBuffer());
  if (btoa(String.fromCharCode(...new Uint8Array(bytes))) !== assets[file]) throw Error("wrong build");
  return response;
}

async function online(file, url = new URL(file, scope)) {
  return verified(file, await fetch(url, { cache: "no-store", redirect: "error" }));
}

async function complete(active = true) {
  if (!(await caches.has(cacheName))) throw Error("no cache");
  const cache = await caches.open(cacheName);
  if (active && (await (await cache.match(seal))?.text()) !== cacheName) throw Error("not activated");
  const entries = await Promise.all(
    Object.keys(assets).map(async file => [file, await verified(file, await cache.match(new URL(file, scope)))])
  );
  return Object.fromEntries(entries);
}

async function install() {
  if (await caches.has(cacheName)) throw Error("occupied release");
  const cache = await caches.open(cacheName);
  try {
    for (const file of Object.keys(assets)) await cache.put(new URL(file, scope), await online(file));
    await complete(false);
    await self.skipWaiting();
  } catch (error) {
    await caches.delete(cacheName);
    throw error;
  }
}
self.addEventListener("install", event => event.waitUntil(install()));

async function activate() {
  await complete(false);
  await self.clients.claim();
  const cache = await caches.open(cacheName);
  await cache.put(seal, new Response(cacheName));
}
self.addEventListener("activate", event => event.waitUntil(activate()));

async function prove(event) {
  const port = event.ports[0];
  try {
    if (event.data.first && !navigations.delete(event.source.id)) throw Error("reopen online");
    // A failed cleanup or activation leaves an unsealed sibling. Never reuse
    // or delete it, and refuse even a previous ON build until resolved.
    for (const key of await caches.keys()) {
      if (
        key.startsWith(prefix) &&
        key !== cacheName &&
        (await (await caches.match(seal, { cacheName: key }))?.text()) !== key
      )
        throw Error("unfinished install");
    }
    await online(index);
    await complete();
    port.postMessage({ build, scope, floor: 3, complete: true });
  } catch {
    port.postMessage(null);
  }
}
self.addEventListener("message", event => {
  if (event.data?.type === "sudoku-release" && event.ports[0]) event.waitUntil(prove(event));
});

async function serve(event, file) {
  try {
    const response = await online(file, event.request.url);
    if (event.resultingClientId && file === index) navigations.add(event.resultingClientId);
    return response;
  } catch {
    return (await complete())[file];
  }
}
self.addEventListener("fetch", event => {
  const { request } = event;
  const url = new URL(request.url);
  if (!url.href.startsWith(scope)) return;
  const file = url.pathname.slice(new URL(scope).pathname.length) || index;
  if (request.mode === "navigate" && (file !== index || request.method !== "GET")) {
    event.respondWith(Response.error());
  } else if (Object.hasOwn(assets, file)) event.respondWith(serve(event, file).catch(() => Response.error()));
});
