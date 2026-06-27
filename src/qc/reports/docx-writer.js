// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — DOCX Writer (Onda U-5-A)
//
//  Zero-dependency .docx builder. Portado de:
//    _archive_qc_app_install/files/core/docx-writer.js (CommonJS)
//  para ESM. Lógica byte-a-byte preservada — apenas os exports e o
//  require(zlib) foram convertidos para ESM.
//
//  Um .docx é um ZIP contendo XMLs bem definidos. Aqui montamos
//  manualmente o ZIP + XMLs mínimos para gerar documentos válidos
//  que abrem em Word, LibreOffice, Pages e Google Docs.
//
//  Sem dependências além de node:zlib (Node built-in).
//
//  API exportada:
//    buildDocx(bodyParts)              → Buffer (.docx)
//    para(text, opts)                  → string XML
//    heading(text, level=1)            → string XML
//    table(rows, opts)                 → string XML
//    emptyPara()                       → string XML
//    pageBreak()                       → string XML
//    esc(s)                            → string (XML-escaped)
// ═══════════════════════════════════════════════════════════════════

import zlib from 'node:zlib';

// ─── CRC-32 IEEE 802.3 (Node não tem crc32 nativo) ──────────────────
const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32Buf(buf) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

// ─── ZIP writer (STORE + DEFLATE) ───────────────────────────────────
// Estrutura ZIP:
//   Local file header (n×)
//   Central directory (n×)
//   End of central directory
function buildZip(entries) {
  // entries: [{ name: string, data: Buffer, deflate?: bool }]
  const localHeaders  = [];
  const centralEntries = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.name, 'utf8');
    const raw     = entry.data;
    const crc     = crc32Buf(raw);
    let   comp    = raw, method = 0;
    if (entry.deflate !== false && raw.length >= 16) {
      const def = zlib.deflateRawSync(raw, { level: 9 });
      if (def.length < raw.length) { comp = def; method = 8; }
    }

    // Local file header (30 bytes + name + compressed data)
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);    // signature
    lh.writeUInt16LE(20, 4);            // version needed
    lh.writeUInt16LE(0, 6);             // flags
    lh.writeUInt16LE(method, 8);        // compression method
    lh.writeUInt16LE(0, 10);            // mod time
    lh.writeUInt16LE(0x21, 12);         // mod date (2026-01-01-ish)
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(comp.length, 18);  // compressed size
    lh.writeUInt32LE(raw.length, 22);   // uncompressed size
    lh.writeUInt16LE(nameBuf.length, 26);
    lh.writeUInt16LE(0, 28);            // extra field length
    const lhFull = Buffer.concat([lh, nameBuf, comp]);
    localHeaders.push(lhFull);

    // Central directory entry (46 bytes + name)
    const ce = Buffer.alloc(46);
    ce.writeUInt32LE(0x02014b50, 0);    // signature
    ce.writeUInt16LE(20, 4);            // version made
    ce.writeUInt16LE(20, 6);            // version needed
    ce.writeUInt16LE(0, 8);             // flags
    ce.writeUInt16LE(method, 10);
    ce.writeUInt16LE(0, 12);
    ce.writeUInt16LE(0x21, 14);
    ce.writeUInt32LE(crc, 16);
    ce.writeUInt32LE(comp.length, 20);
    ce.writeUInt32LE(raw.length, 24);
    ce.writeUInt16LE(nameBuf.length, 28);
    ce.writeUInt16LE(0, 30);            // extra len
    ce.writeUInt16LE(0, 32);            // comment len
    ce.writeUInt16LE(0, 34);            // disk start
    ce.writeUInt16LE(0, 36);            // internal attrs
    ce.writeUInt32LE(0, 38);            // external attrs
    ce.writeUInt32LE(offset, 42);       // local header offset
    const ceFull = Buffer.concat([ce, nameBuf]);
    centralEntries.push(ceFull);
    offset += lhFull.length;
  }

  const centralDir = Buffer.concat(centralEntries);
  const localAll   = Buffer.concat(localHeaders);

  // End of central directory record
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(0, 4);
  eocd.writeUInt16LE(0, 6);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(localAll.length, 16);
  eocd.writeUInt16LE(0, 20);

  return Buffer.concat([localAll, centralDir, eocd]);
}

// ─── XML helpers ────────────────────────────────────────────────────

/**
 * Escapa caracteres especiais XML.
 */
export function esc(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

/**
 * Parágrafo com runs.
 * text: string | [{ t, bold?, italic?, size?, color?, font? }]
 * opts: { bold, italic, size, align, color, font, spacingBefore, spacingAfter }
 */
export function para(text, opts = {}) {
  const runs = Array.isArray(text) ? text : [{ t: text, ...opts }];

  const align = opts.align
    ? `<w:pPr><w:jc w:val="${opts.align}"/></w:pPr>`
    : '';

  const spacing = (opts.spacingBefore || opts.spacingAfter)
    ? `<w:pPr><w:spacing w:before="${opts.spacingBefore || 0}" w:after="${opts.spacingAfter || 0}"/>${align ? align.replace(/<\/?w:pPr>/g, '') : ''}</w:pPr>`
    : align;

  const runXml = runs.map(r => {
    const rpr = [];
    if (r.bold)   rpr.push('<w:b/><w:bCs/>');
    if (r.italic) rpr.push('<w:i/>');
    if (r.size)   rpr.push(`<w:sz w:val="${r.size}"/><w:szCs w:val="${r.size}"/>`);
    if (r.color)  rpr.push(`<w:color w:val="${r.color}"/>`);
    if (r.font)   rpr.push(`<w:rFonts w:ascii="${r.font}" w:hAnsi="${r.font}"/>`);
    const rprXml  = rpr.length ? `<w:rPr>${rpr.join('')}</w:rPr>` : '';
    const txt     = esc(r.t == null ? r : r.t);
    const hasSpace = /^\s|\s$/.test(txt);
    return `<w:r>${rprXml}<w:t${hasSpace ? ' xml:space="preserve"' : ''}>${txt}</w:t></w:r>`;
  }).join('');

  return `<w:p>${spacing}${runXml}</w:p>`;
}

/**
 * Heading com cor azul ARGO. level: 1 | 2 | 3.
 */
export function heading(text, level = 1) {
  const size = level === 1 ? 32 : level === 2 ? 26 : 22;
  return para(
    [{ t: text, bold: true, size, font: 'Calibri', color: '1F3A68' }],
    { spacingBefore: 180, spacingAfter: 80 }
  );
}

/**
 * Tabela simples com bordas cinza.
 * rows: [[cell, cell], [cell, cell]]
 * cell: string | { text?, bold?, shade?, width?, size?, paras? }
 * opts: { totalWidth?, colWidths? }
 */
export function table(rows, opts = {}) {
  const colCount   = Math.max(...rows.map(r => r.length));
  const totalWidth = opts.totalWidth || 9360;   // DXA — US Letter, margens 1"
  const colWidths  = opts.colWidths  || new Array(colCount).fill(Math.floor(totalWidth / colCount));

  const tblGrid = `<w:tblGrid>${colWidths.map(w => `<w:gridCol w:w="${w}"/>`).join('')}</w:tblGrid>`;

  const rowsXml = rows.map(row => {
    const cellsXml = row.map((cell, i) => {
      const c       = typeof cell === 'string' ? { text: cell } : cell;
      const shade   = c.shade ? `<w:shd w:val="clear" w:color="auto" w:fill="${c.shade}"/>` : '';
      const cellW   = c.width || colWidths[i];
      const paraXml = Array.isArray(c.paras)
        ? c.paras.join('')
        : para(c.text || '', { bold: c.bold, size: c.size });
      return `<w:tc><w:tcPr><w:tcW w:w="${cellW}" w:type="dxa"/>${shade}</w:tcPr>${paraXml}</w:tc>`;
    }).join('');
    return `<w:tr>${cellsXml}</w:tr>`;
  }).join('');

  const tblBorders = `<w:tblBorders>
    <w:top     w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
    <w:left    w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
    <w:bottom  w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
    <w:right   w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
    <w:insideH w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
    <w:insideV w:val="single" w:sz="4" w:space="0" w:color="CCCCCC"/>
  </w:tblBorders>`;

  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="${totalWidth}" w:type="dxa"/>
      ${tblBorders}
      <w:tblLook w:val="04A0"/>
    </w:tblPr>
    ${tblGrid}
    ${rowsXml}
  </w:tbl>`;
}

/** Parágrafo vazio (separador). */
export function emptyPara() { return '<w:p/>'; }

/** Quebra de página. */
export function pageBreak() { return '<w:p><w:r><w:br w:type="page"/></w:r></w:p>'; }

// ─── Document packager ───────────────────────────────────────────────

/**
 * Monta o .docx completo a partir de um array de strings XML
 * (parágrafos e tabelas gerados pelas funções acima).
 * Retorna um Buffer pronto para gravar em disco ou enviar via IPC.
 *
 * @param {string[]} bodyParts  Array de XML (para(), heading(), table(), etc.)
 * @returns {Buffer}
 */
export function buildDocx(bodyParts) {
  const bodyXml = bodyParts.join('\n');

  const contentTypes = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml"  ContentType="application/xml"/>
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml"   ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
</Types>`;

  const rootRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

  const docRels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
</Relationships>`;

  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr>
      <w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/>
      <w:sz w:val="22"/><w:szCs w:val="22"/>
    </w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr>
      <w:spacing w:after="120" w:line="276" w:lineRule="auto"/>
    </w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/>
  </w:style>
</w:styles>`;

  const document = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:body>
    ${bodyXml}
    <w:sectPr>
      <w:pgSz w:w="12240" w:h="15840"/>
      <w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="720" w:footer="720" w:gutter="0"/>
      <w:cols w:space="720"/>
    </w:sectPr>
  </w:body>
</w:document>`;

  const entries = [
    { name: '[Content_Types].xml',          data: Buffer.from(contentTypes, 'utf8') },
    { name: '_rels/.rels',                  data: Buffer.from(rootRels, 'utf8') },
    { name: 'word/document.xml',            data: Buffer.from(document, 'utf8') },
    { name: 'word/styles.xml',              data: Buffer.from(styles, 'utf8') },
    { name: 'word/_rels/document.xml.rels', data: Buffer.from(docRels, 'utf8') },
  ];

  return buildZip(entries);
}
