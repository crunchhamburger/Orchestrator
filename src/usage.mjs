export function solve(u) {
  if (u === null || typeof u !== 'object' || Array.isArray(u)) return null;
  let sum = 0;
  for (const k of ['inputTokens', 'outputTokens', 'cacheRead', 'cacheWrite']) {
    const own = Object.prototype.hasOwnProperty.call(u, k);
    if (!own && k.startsWith('cache')) continue;
    const v = own ? u[k] : null;
    if (!Number.isSafeInteger(v) || v < 0) return null;
    sum += v;
    if (!Number.isSafeInteger(sum)) return null;
  }
  return sum;
}
