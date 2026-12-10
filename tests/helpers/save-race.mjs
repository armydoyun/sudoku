import { KEYS as K } from "../../js/app/storage.js";
import { createPersistence } from "../../js/app/persistence.js";
import { createCompletion } from "../../js/app/completion.js";
import { createPracticeSlots } from "../../js/app/practice-slots.js";
import { createGame, serializeGame } from "../../js/core/game.js";

const games = [5, 77].map((seed, i) => Object.assign(createGame(seed, "easy"), { attemptId: "lab-" + i }));
export const fixture = () => ({
  [K.rev]: JSON.stringify({ n: 1, tab: "seed" }),
  [K.current]: JSON.stringify(serializeGame(games[0])),
  [K.library]: JSON.stringify(games.map(serializeGame)),
});
export function plan(store, tab, kind) {
  const slots = createPracticeSlots({ store });
  const persistence = createPersistence({ store, onQuarantined() {} });
  const completion = createCompletion({ slots, parseLibrary: persistence.parseLibrary });
  const id = kind === "same" ? 0 : tab === "A" ? 0 : 1;
  if (kind === "guard") return () => ({ writes: { [K.current]: { lab: tab } }, guard: [K.current], value: tab });
  return read =>
    completion.planFinish(games[id], null, read, {
      preserve: true,
      completedAt: 100,
      today: () => "2026-12-10",
      stored: true,
    });
}
export function facts(raw) {
  const get = k => JSON.parse(raw[k] ?? "null");
  return {
    rev: get(K.rev),
    done: get(K.attempts)?.done ?? [],
    wins: get(K.records)?.levels.easy.wins ?? 0,
    history: get(K.history)?.items?.length ?? 0,
    library: get(K.library)?.map(g => g.attemptId) ?? [],
    current: get(K.current)?.lab ?? null,
  };
}

// Each agent sees its own snapshot until the test propagates a specific key.
export function propagation(raw, shared = false) {
  const disk = new Map(Object.entries(raw));
  const views = shared ? [disk, disk] : [new Map(disk), new Map(disk)];
  const areas = views.map(view => ({
    getItem: key => view.get(key) ?? null,
    setItem(key, text) {
      view.set(key, text);
      disk.set(key, text);
    },
    removeItem(key) {
      view.delete(key);
      disk.delete(key);
    },
  }));
  return {
    disk,
    areas,
    propagate(key) {
      if (disk.has(key)) views[1].set(key, disk.get(key));
      else views[1].delete(key);
    },
  };
}
