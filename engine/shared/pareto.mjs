// Shared capacity/core dominance calculation.
/** @template {string} K @param {Record<K, number>} a @param {Record<K, number>} b @param {K[]} keys */
export function dominatesMin(a, b, keys) {
  return keys.every((k) => a[k] <= b[k]) && keys.some((k) => a[k] < b[k]);
}

/** @template {string} K @template {Record<K, number>} T @param {T[]} items @param {K[]} keys */
export function paretoMinimal(items, keys) {
  return items.filter((x) => !items.some((y) => y !== x && dominatesMin(y, x, keys)));
}
