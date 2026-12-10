// Only the source test entry uses this selection. Production startup still opens its legacy store directly.
import { probeAuthority } from "./save-authority.js";
import { identifier, SaveError } from "./save-head.js";

export const SAVE_MARKER = "sudoku.saveAuthority";

/** @param {Pick<Storage, "getItem"> | null} area */
export function readSaveMarker(area) {
  let text;
  try {
    if (!area) return { state: /** @type {const} */ ("denied") };
    text = area.getItem(SAVE_MARKER);
  } catch {
    return { state: /** @type {const} */ ("denied") };
  }
  if (text === null) return { state: /** @type {const} */ ("absent") };
  try {
    const marker = JSON.parse(text);
    if (marker?.format === 1 && identifier(marker.epoch) && Object.keys(marker).length === 2)
      return { state: /** @type {const} */ ("present"), epoch: /** @type {string} */ (marker.epoch) };
  } catch {
    // A malformed marker is evidence, including an empty string or JSON null.
  }
  return { state: /** @type {const} */ ("invalid") };
}

/** A legacy candidate must still enter under the transition boundary.
 * @param {Pick<Storage, "getItem"> | null} area
 * @param {Parameters<typeof probeAuthority>[0]} [options]
 */
export async function inspectSaveStartup(area, options) {
  const marker = readSaveMarker(area);
  const database = await probeAuthority(options).then(
    ({ epoch }) => ({ state: /** @type {const} */ ("head"), epoch }),
    error => ({ state: error instanceof SaveError ? error.code : "open" })
  );
  const evidence = { marker, database };
  if (marker.state === "absent" && database.state === "absent")
    return { kind: /** @type {const} */ ("legacy-candidate"), ...evidence };
  if (marker.state === "present" && "epoch" in database && database.epoch === marker.epoch)
    return { kind: /** @type {const} */ ("idb"), epoch: marker.epoch, ...evidence };
  return { kind: /** @type {const} */ ("hold"), ...evidence };
}
