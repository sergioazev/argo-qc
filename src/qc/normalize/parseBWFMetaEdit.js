export function parseBWFMetaEdit(output = "") {
  return {
    source: "bwfmetaedit",
    description: matchValue(output, /^Description\s*:\s*(.*)$/im),
    originator: matchValue(output, /^Originator\s*:\s*(.*)$/im),
    originationDate: matchValue(output, /^OriginationDate\s*:\s*(.*)$/im),
    timeReference: matchValue(output, /^TimeReference\s*:\s*(.*)$/im),
    codingHistory: matchValue(output, /^CodingHistory\s*:\s*(.*)$/im),
    hasTimeReference: /^TimeReference\s*:\s*\S+/im.test(output),
    raw: output
  };
}

function matchValue(text, regex) {
  const m = regex.exec(text);
  return m ? m[1].trim() : null;
}
