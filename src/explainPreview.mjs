export function explainPreview(action, counts) {
  const fallback = "Check the file list before continuing.";
  const keys = ["new", "identical", "conflict", "m4Only"];

  if (counts === null || typeof counts !== "object" || Array.isArray(counts)) return fallback;
  if (Object.keys(counts).length !== keys.length) return fallback;
  if (!keys.every((key) =>
    Object.prototype.hasOwnProperty.call(counts, key) &&
    Number.isSafeInteger(counts[key]) &&
    counts[key] >= 0
  )) return fallback;

  const added = counts.new;
  const conflicts = counts.conflict;

  if (action === "conflict" && conflicts > 0) {
    return conflicts === 1
      ? "1 conflict blocks this transfer. Nothing will be copied."
      : `${conflicts} conflicts block this transfer. Nothing will be copied.`;
  }
  if (action === "stage" && conflicts === 0 && added > 0) {
    return added === 1
      ? "1 new file ready. Existing M4 files stay unchanged."
      : `${added} new files ready. Existing M4 files stay unchanged.`;
  }
  if (action === "unchanged" && conflicts === 0 && added === 0) {
    return "No new files. Existing M4 files stay unchanged.";
  }
  return fallback;
}
