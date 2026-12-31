export function usageShares(writer, review, plan) {
  const counts = [writer, review, plan];
  if (!counts.every((n) => Number.isSafeInteger(n) && n >= 0)) return null;
  const total = writer + review + plan;
  if (total === 0 || total > Math.floor(Number.MAX_SAFE_INTEGER / 100)) return null;
  const remainders = counts.map((n) => (100 * n) % total);
  const shares = counts.map((n, i) => (100 * n - remainders[i]) / total + 0);
  const left = 100 - shares[0] - shares[1] - shares[2];
  [0, 1, 2]
    .sort((a, b) => remainders[b] - remainders[a] || a - b)
    .slice(0, left)
    .forEach((i) => shares[i]++);
  return shares;
}
