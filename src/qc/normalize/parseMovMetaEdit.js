export function parseMovMetaEdit(output = "") {
  return {
    source: "movmetaedit",
    hasTimecode: /time\s*code|timecode|TimeCode/i.test(output),
    color: {
      primaries: matchValue(output, /Color\s*Primaries\s*[:=]\s*(.+)/i),
      transfer: matchValue(output, /Transfer\s*Characteristics\s*[:=]\s*(.+)/i),
      matrix: matchValue(output, /Matrix\s*Coefficients\s*[:=]\s*(.+)/i)
    },
    raw: output
  };
}

function matchValue(text, regex) {
  const m = regex.exec(text);
  return m ? m[1].trim() : null;
}
