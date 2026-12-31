export function nextStep(job) {
  const out = (group, label) => ({ group, label });
  const unknown = () => out('unknown', 'Check status');

  if (job === null || typeof job !== 'object' || Array.isArray(job)) return unknown();
  const own = key => (Object.prototype.hasOwnProperty.call(job, key) ? job[key] : undefined);

  if (own('integrity') === false) return out('decision', 'Inspect changed evidence');

  const status = own('status');
  if (typeof status !== 'string') return unknown();

  const attempt = own('attempt');
  if (status === 'blocked' && typeof attempt === 'number' && attempt >= 2) return out('decision', 'Revise goal');
  if (status === 'reported' && own('kind') === 'room') return out('report', 'Read creative discussion');

  const table = {
    draft: ['decision', 'Review assignment'],
    queued: ['active', 'Queued'],
    writing: ['active', 'Writing code'],
    reviewing: ['active', 'Checking the change'],
    discussing: ['active', 'Comparing ideas'],
    researching: ['active', 'Gathering evidence'],
    checking: ['active', 'Running tests'],
    blocked: ['decision', 'Review feedback'],
    paused: ['decision', 'Resume or reassign'],
    awaiting_test: ['test', 'Test saved code'],
    needs_brief: ['decision', 'Revise goal'],
    reported: ['report', 'Read report'],
    verified: ['proof', 'View evidence'],
    superseded: ['history', 'View replacement'],
    stopped: ['history', 'View history']
  };

  return Object.prototype.hasOwnProperty.call(table, status) ? out(...table[status]) : unknown();
}
