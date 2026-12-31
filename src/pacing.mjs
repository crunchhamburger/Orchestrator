const MINUTE = 60_000;

const p75 = (values) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * 0.75) - 1];

function dataProblem(windows, observedAt, now) {
  if (!windows) return 'Usage data is missing';
  if (!Number.isFinite(observedAt) || now - observedAt > 15 * MINUTE) return 'Usage data is stale';
  for (const [key, label] of [['five_hour', 'Five-hour'], ['seven_day', 'Weekly']]) {
    const w = windows[key];
    if (!w) return `${label} usage data is missing`;
    if (!Number.isFinite(w.utilization) || w.utilization < 0 || w.utilization > 1)
      return `${label} utilization is invalid`;
    if (!Number.isFinite(w.resetsAt)) return `${label} reset time is invalid`;
    if (w.resetsAt <= now) return `${label} usage data is from an already-reset window`;
    if (!['allowed', 'allowed_warning', 'rejected'].includes(w.status))
      return `${label} status is unknown`;
  }
  return null;
}

export function plan({ now, windows, history, promptBytes, cap, spent, reserved, observedAt }) {
  const output = Math.max(512, Math.ceil(history.length ? p75(history.map((h) => h.outputTokens)) : 1200));
  const tokens = Math.ceil(promptBytes / 3) + 1200 + output;
  const durationMs = history.length
    ? Math.max(30_000, Math.ceil(p75(history.map((h) => h.durationMs))))
    : 120_000;
  const result = (reason, pace) => ({ tokens, durationMs, allowed: reason === 'Ready', reason, pace });

  const problem = dataProblem(windows, observedAt, now);
  if (problem) return result(problem, 0);

  const { five_hour: fiveHour, seven_day: weekly } = windows;
  const rampMs = 225 * MINUTE;
  const elapsed = Math.min(rampMs, Math.max(0, Math.trunc(now - (fiveHour.resetsAt - 300 * MINUTE))));
  const paceNumerator = 3 * rampMs + 7 * elapsed;
  const paceDenominator = 10 * rampMs;
  const pace = paceNumerator / paceDenominator;
  const committed = spent + reserved + tokens;

  if (committed > cap) return result('Projected tokens exceed the remaining local budget', pace);
  if (fiveHour.status === 'rejected' || weekly.status === 'rejected')
    return result('Provider is rejecting requests', pace);
  if (weekly.utilization >= 0.9) return result('Weekly usage is at least 90%', pace);
  if (fiveHour.utilization >= 0.8) return result('Five-hour usage is at least 80%', pace);
  if (now + durationMs >= fiveHour.resetsAt - 15 * MINUTE)
    return result('Task would finish too close to the five-hour reset', pace);
  if (committed * paceDenominator > cap * paceNumerator)
    return result('Projected local spend is ahead of the current pace', pace);
  return result('Ready', pace);
}
