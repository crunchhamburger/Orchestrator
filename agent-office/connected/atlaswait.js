export function deviceInterval(sandboxAt, deviceAt, observedAt) {
  const isTime = (value) => Number.isSafeInteger(value) && value >= 0;
  const unavailable = { state: "unavailable", elapsedMs: null };

  if (!isTime(sandboxAt) || !isTime(observedAt) || sandboxAt > observedAt) {
    return unavailable;
  }

  if (deviceAt === null) {
    return { state: "waiting", elapsedMs: observedAt - sandboxAt };
  }

  if (!isTime(deviceAt) || deviceAt < sandboxAt || deviceAt > observedAt) {
    return unavailable;
  }

  return { state: "confirmed", elapsedMs: deviceAt - sandboxAt };
}
