export function stageDecision(summary) {
  const isRecord = (value, keys) =>
    value !== null &&
    typeof value === 'object' &&
    !Array.isArray(value) &&
    Object.keys(value).length === keys.length &&
    keys.every((key) => Object.prototype.hasOwnProperty.call(value, key));

  if (!isRecord(summary, ['counts', 'copyCandidates'])) return 'invalid';

  const { counts, copyCandidates } = summary;
  const countKeys = ['new', 'identical', 'conflict', 'm4Only'];

  if (!isRecord(counts, countKeys)) return 'invalid';
  if (!countKeys.every((key) => Number.isSafeInteger(counts[key]) && counts[key] >= 0)) return 'invalid';
  if (!Array.isArray(copyCandidates) || copyCandidates.length !== counts.new) return 'invalid';
  if (!copyCandidates.every((item) => typeof item === 'string' && item.trim() !== '')) return 'invalid';
  if (new Set(copyCandidates).size !== copyCandidates.length) return 'invalid';

  if (counts.conflict > 0) return 'conflict';
  return counts.new > 0 ? 'stage' : 'unchanged';
}
