// Shared capacity/core dominance calculation.
export function dominatesMin(a, b, keys) {
  return keys.every((k) => a[k] <= b[k]) && keys.some((k) => a[k] < b[k]);
}

export function paretoMinimal(items, keys) {
  return items.filter((x) => !items.some((y) => y !== x && dominatesMin(y, x, keys)));
}
