export function mergeMarkers(...groups) {
  return groups.flat().filter(Boolean).sort((a, b) => (a.time || 0) - (b.time || 0));
}
