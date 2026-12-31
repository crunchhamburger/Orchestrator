export function activeRules(rules, context, now) {
  const isRecord = (v) => v !== null && typeof v === "object" && !Array.isArray(v);
  const isText = (v) => typeof v === "string" && v.trim() !== "";

  if (!Array.isArray(rules) || !isRecord(context) || !Number.isFinite(now)) return [];

  const same = (rule, key) => isText(rule[key]) && rule[key] === context[key];
  const scopes = {
    global: () => true,
    project: (rule) => same(rule, "project"),
    phase: (rule) => same(rule, "project") && same(rule, "phase"),
    task: (rule) => same(rule, "project") && same(rule, "task"),
  };

  const isValid = (rule) =>
    isRecord(rule) &&
    rule.source === "owner" &&
    rule.kind === "rule" &&
    isText(rule.id) &&
    isText(rule.text) &&
    ["project", "phase", "task"].every((key) => rule[key] === undefined || isText(rule[key])) &&
    (rule.revoked === undefined || rule.revoked === false) &&
    (rule.expiresAt === undefined || rule.expiresAt === null ||
      (Number.isFinite(rule.expiresAt) && rule.expiresAt > now));

  return rules.filter(
    (rule) => isValid(rule) && typeof rule.scope === "string" && Object.hasOwn(scopes, rule.scope) && scopes[rule.scope](rule),
  );
}
