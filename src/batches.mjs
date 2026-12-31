export function solve(costs, capacity) {
  const isPositive = (n) => Number.isSafeInteger(n) && n > 0;
  if (!Array.isArray(costs) || costs.length > 200 || !isPositive(capacity)) return null;

  const groups = [];
  let group = [];
  let used = 0;

  for (let i = 0; i < costs.length; i++) {
    if (!Object.prototype.hasOwnProperty.call(costs, i)) return null;
    const cost = costs[i];
    if (!isPositive(cost) || cost > capacity) return null;

    if (cost > capacity - used) {
      groups.push(group);
      group = [];
      used = 0;
    }

    group.push(i);
    used += cost;
  }

  if (group.length > 0) groups.push(group);
  return groups;
}
