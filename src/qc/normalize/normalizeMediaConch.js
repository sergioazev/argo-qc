export function normalizeMediaConch(raw = {}) {
  if (raw.skipped) {
    return { source: "mediaconch", skipped: true, status: "skipped", rules: [], errors: [], raw };
  }
  const rules = extractRules(raw);
  const errors = rules.filter(r => r.status === "fail" || r.status === "false");
  return {
    source: "mediaconch",
    skipped: false,
    status: errors.length ? "fail" : "pass",
    rules,
    errors,
    raw
  };
}

function extractRules(node, out = []) {
  if (!node || typeof node !== "object") return out;
  const status = node.conformance || node.status || node.result || node.Result || null;
  const name = node.name || node.Name || node.rule || node.Rule || node.policy || null;
  if (name && status) {
    out.push({
      name: String(name),
      status: String(status).toLowerCase(),
      message: node.error || node.message || node.Message || null
    });
  }
  for (const value of Object.values(node)) {
    if (Array.isArray(value)) value.forEach(v => extractRules(v, out));
    else if (value && typeof value === "object") extractRules(value, out);
  }
  return out;
}
