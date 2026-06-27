export function createMarker({
  time = 0,
  type = "qc",
  subtype = "unknown",
  severity = "info",
  message = "",
  source = "internal"
}) {
  return {
    id: (typeof crypto !== "undefined" && crypto.randomUUID)
      ? crypto.randomUUID()
      : `m_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
    time,
    type,
    subtype,
    severity,
    message,
    source
  };
}
