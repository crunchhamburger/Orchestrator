export function summarizeCalls(calls) {
  if (!Array.isArray(calls)) return [];
  const order = ["claude", "gpt", "gemini", "qwen", "other"];
  const groups = order.map((provider) => ({ provider, calls: 0, sum: 0, valid: 0, unknown: 0, overflow: false }));
  for (const call of calls) {
    const isObject = call !== null && typeof call === "object";
    const index = isObject ? order.indexOf(call.provider) : -1;
    const group = groups[index === -1 ? order.length - 1 : index];
    const total = isObject ? call.totalTokens : undefined;
    group.calls++;
    if (Number.isSafeInteger(total) && total >= 0) {
      group.valid++;
      if (total > Number.MAX_SAFE_INTEGER - group.sum) group.overflow = true;
      else group.sum += total;
    } else {
      group.unknown++;
    }
  }
  return groups
    .filter((group) => group.calls > 0)
    .map(({ provider, calls, sum, valid, unknown, overflow }) => ({
      provider,
      calls,
      knownTokens: valid === 0 || overflow ? null : sum,
      unknown,
    }));
}
