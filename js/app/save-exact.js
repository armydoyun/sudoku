// Compare structured clones to a verified JSON snapshot. JSON.stringify alone silently drops
// undefined fields, converts exotic values and normalizes -0. Reject all such differences.
export function sameSnapshot(actual, expected) {
  if (Object.is(actual, expected)) return true;
  if (!actual || !expected || typeof actual !== "object" || typeof expected !== "object") return false;
  const proto = Object.getPrototypeOf(actual);
  if (proto !== Object.getPrototypeOf(expected) || (proto !== Array.prototype && proto !== Object.prototype))
    return false;
  if (Array.isArray(actual) && actual.length !== expected.length) return false;
  const keys = Object.keys(actual);
  return (
    keys.length === Object.keys(expected).length &&
    keys.every(key => Object.hasOwn(expected, key) && sameSnapshot(actual[key], expected[key]))
  );
}
