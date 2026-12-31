export function summarizeFiles(rows) {
  const counts = { new: 0, identical: 0, conflict: 0, m4Only: 0 };
  const copyCandidates = [];

  for (const { path, status } of rows) {
    if (typeof status !== 'string' || !Object.hasOwn(counts, status)) {
      throw new Error(`Unknown status: ${String(status)}`);
    }
    counts[status] += 1;
    if (status === 'new') copyCandidates.push(path);
  }

  return { counts, copyCandidates: copyCandidates.sort() };
}
