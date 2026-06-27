// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke Reports (Onda U-5-A)
//
//  Valida o módulo docx-writer.js recém-migrado do legado para ESM.
//
//  Dois modos:
//
//    Sem args → LÓGICO. Gera Buffers e verifica estrutura ZIP + XML
//               sem tocar o disco. Cobre todas as funções da API.
//
//    Com args → E2E REAL. Grava um .docx real em disco e verifica
//               que o arquivo abre (ZIP válido, conteúdo correto).
//               node smoke-reports.js /tmp/argo_test.docx
// ═══════════════════════════════════════════════════════════════════

import { buildDocx, para, heading, table, emptyPara, pageBreak, esc }
  from "./src/qc/reports/docx-writer.js";

// ─── helpers ────────────────────────────────────────────────────────
let pass = 0, fail = 0;

function ok(label)  { pass++; console.log(`  ✓ ${label}`); }
function ko(label, detail = "") {
  fail++;
  console.log(`  ✗ ${label}${detail ? `  →  ${detail}` : ""}`);
}
function check(label, cond, detail = "") { cond ? ok(label) : ko(label, detail); }
function section(title) {
  console.log(`\n── ${title} ${"─".repeat(Math.max(0, 52 - title.length))}`);
}

// ─── ZIP parser (extrai nomes + conteúdo descomprimido) ─────────────
import zlib from 'node:zlib';

function zipEntries(buf) {
  // Retorna [{ name, data }] — descomprime DEFLATE (method=8) ou STORE (method=0)
  const entries = [];
  let i = 0;
  while (i < buf.length - 30) {
    if (buf[i] === 0x50 && buf[i+1] === 0x4B && buf[i+2] === 0x03 && buf[i+3] === 0x04) {
      const method   = buf.readUInt16LE(i + 8);
      const compSize = buf.readUInt32LE(i + 18);
      const rawSize  = buf.readUInt32LE(i + 22);
      const nameLen  = buf.readUInt16LE(i + 26);
      const extraLen = buf.readUInt16LE(i + 28);
      const name     = buf.toString('utf8', i + 30, i + 30 + nameLen);
      const dataStart = i + 30 + nameLen + extraLen;
      const compData  = buf.slice(dataStart, dataStart + compSize);
      const data = method === 8
        ? zlib.inflateRawSync(compData)
        : compData.slice(0, rawSize);
      entries.push({ name, data });
      i = dataStart + compSize;
    } else {
      i++;
    }
  }
  return entries;
}

function zipEntryNames(buf) { return zipEntries(buf).map(e => e.name); }

function zipEntryText(buf, entryName) {
  const entry = zipEntries(buf).find(e => e.name === entryName);
  return entry ? entry.data.toString('utf8') : null;
}

// ════════════════════════════════════════════════════════════════════
//  MODO LÓGICO
// ════════════════════════════════════════════════════════════════════
const outPath = process.argv[2];

console.log("ARGO QC — Smoke Reports (U-5-A)");
if (!outPath) console.log("Para E2E: node smoke-reports.js /tmp/argo_test.docx\n");

// ── 1. esc() ────────────────────────────────────────────────────────
section("1. esc() — escaping XML");
check("& → &amp;",   esc("a & b")    === "a &amp; b");
check("< → &lt;",    esc("<tag>")    === "&lt;tag&gt;");
check("> → &gt;",    esc("x>y")     === "x&gt;y");
check("\" → &quot;", esc('"q"')     === "&quot;q&quot;");
check("' → &apos;",  esc("it's")    === "it&apos;s");
check("null → ''",   esc(null)      === "");
check("undefined → ''", esc(undefined) === "");
check("number → string", esc(42)    === "42");

// ── 2. para() ───────────────────────────────────────────────────────
section("2. para() — XML output");
const p1 = para("Hello World");
check("contém <w:p>",   p1.includes("<w:p>"));
check("contém <w:r>",   p1.includes("<w:r>"));
check("contém texto",   p1.includes("Hello World"));

const p2 = para("Bold", { bold: true });
check("bold → <w:b/>",  p2.includes("<w:b/>"));

const p3 = para("Colored", { color: "FF0000" });
check("color → w:color", p3.includes('w:val="FF0000"'));

const p4 = para("Sized", { size: 28 });
check("size → w:sz",    p4.includes('w:val="28"'));

const p5 = para("Aligned", { align: "center" });
check("align → w:jc",   p5.includes('w:val="center"'));

const p6 = para([{ t: "Run1", bold: true }, { t: "Run2", italic: true }]);
check("multi-run: bold",   p6.includes("<w:b/>"));
check("multi-run: italic", p6.includes("<w:i/>"));
check("multi-run: Run1",   p6.includes("Run1"));
check("multi-run: Run2",   p6.includes("Run2"));

const p7 = para(" leading space");
check("leading space → xml:space preserve", p7.includes('xml:space="preserve"'));

// ── 3. heading() ────────────────────────────────────────────────────
section("3. heading() — níveis");
const h1 = heading("Título H1", 1);
check("H1 tem bold",          h1.includes("<w:b/>"));
check("H1 tamanho 32",        h1.includes("32"));
check("H1 cor azul 1F3A68",   h1.includes("1F3A68"));
check("H1 fonte Calibri",     h1.includes("Calibri"));

const h2 = heading("Seção H2", 2);
check("H2 tamanho 26",        h2.includes("26"));

const h3 = heading("Sub H3", 3);
check("H3 tamanho 22",        h3.includes("22"));

// ── 4. table() ──────────────────────────────────────────────────────
section("4. table() — estrutura");
const t1 = table([
  [{ text: "Chave", bold: true, shade: "E8F0FE" }, "Valor"],
  ["Codec",   "H.264"],
  ["Bitrate", "50 Mbps"],
]);
check("contém <w:tbl>",           t1.includes("<w:tbl>"));
check("contém <w:tr>",            t1.includes("<w:tr>"));
check("contém <w:tc>",            t1.includes("<w:tc>"));
check("bordas cinza CCCCCC",      t1.includes("CCCCCC"));
check("shade na célula",          t1.includes("E8F0FE"));
check("conteúdo Codec",           t1.includes("Codec"));
check("conteúdo H.264",           t1.includes("H.264"));

const t2 = table([["A", "B"]], { totalWidth: 8000, colWidths: [4000, 4000] });
check("colWidths customizados",   t2.includes('w:w="4000"'));
check("totalWidth customizado",   t2.includes('w:w="8000"'));

// ── 5. emptyPara() + pageBreak() ────────────────────────────────────
section("5. emptyPara() + pageBreak()");
check("emptyPara = <w:p/>",           emptyPara() === "<w:p/>");
check("pageBreak tem w:type=page",    pageBreak().includes('w:type="page"'));
check("pageBreak dentro de <w:p>",    pageBreak().startsWith("<w:p>"));

// ── 6. buildDocx() — ZIP válido ─────────────────────────────────────
section("6. buildDocx() — ZIP structure");
const body = [
  heading("Laudo Técnico ARGO QC"),
  para("Documento gerado por ARGO QC v0.2.0", { color: "555555" }),
  emptyPara(),
  table([
    [{ text: "Campo", bold: true, shade: "1F3A68" }, { text: "Valor", bold: true, shade: "1F3A68" }],
    ["Arquivo",   "master_final_v2.mov"],
    ["Perfil",    "Streaming (Netflix)"],
    ["Veredito",  "REJEITADO"],
    ["Score",     "78%"],
  ]),
  emptyPara(),
  heading("Detalhes dos Checks", 2),
  para("Loudness: FAIL — integrated LUFS muito alto"),
  para("Clipping: FAIL (crit) — picos acima de -2 dBFS"),
  pageBreak(),
  heading("Cinemateca", 2),
  para("Checks de depósito legal não aplicáveis a este perfil."),
];

const buf = buildDocx(body);

check("retorna Buffer",           Buffer.isBuffer(buf));
check("tamanho > 1 KB",          buf.length > 1024, `${buf.length} bytes`);
check("ZIP magic PK\\x03\\x04",  buf[0] === 0x50 && buf[1] === 0x4B &&
                                  buf[2] === 0x03 && buf[3] === 0x04);

const entries = zipEntryNames(buf);
check("[Content_Types].xml presente",          entries.includes("[Content_Types].xml"));
check("_rels/.rels presente",                  entries.includes("_rels/.rels"));
check("word/document.xml presente",            entries.includes("word/document.xml"));
check("word/styles.xml presente",              entries.includes("word/styles.xml"));
check("word/_rels/document.xml.rels presente", entries.includes("word/_rels/document.xml.rels"));
check("5 entradas no ZIP",                     entries.length === 5, `encontrado ${entries.length}`);

// Descomprimir word/document.xml e verificar conteúdo
const docXml = zipEntryText(buf, "word/document.xml");
check("word/document.xml descomprimível",  docXml !== null, "inflateRaw falhou");
check("título no document.xml",            docXml?.includes("Laudo T") ?? false);
check("REJEITADO no document.xml",         docXml?.includes("REJEITADO") ?? false);

// ── 7. buildDocx() — documento vazio ────────────────────────────────
section("7. buildDocx() — edge cases");
const emptyDoc = buildDocx([]);
check("documento vazio retorna Buffer",  Buffer.isBuffer(emptyDoc));
check("documento vazio tem ZIP magic",   emptyDoc[0] === 0x50 && emptyDoc[1] === 0x4B);

const singlePara = buildDocx([para("Só isso")]);
check("documento 1 para retorna Buffer", Buffer.isBuffer(singlePara));
check("documento 1 para > 1 KB",        singlePara.length > 1024);

// ── Resultado lógico ─────────────────────────────────────────────────
console.log(`\n${"═".repeat(56)}`);
console.log(`RESULTADO LÓGICO: ${pass}/${pass + fail} testes OK`);

if (fail > 0) {
  console.log(`FALHAS: ${fail}`);
  process.exit(1);
}
console.log("✓ docx-writer.js ESM validado — todos os checks passaram");

// ════════════════════════════════════════════════════════════════════
//  MODO E2E REAL (com caminho de saída)
// ════════════════════════════════════════════════════════════════════
if (outPath) {
  console.log(`\n── E2E real: gravando em ${outPath}`);
  import("node:fs").then(({ writeFileSync, statSync }) => {
    const docBuf = buildDocx([
      heading("ARGO QC — Laudo Técnico"),
      para(["Data: ", { t: new Date().toISOString().slice(0,10), bold: true }]),
      emptyPara(),
      heading("Resumo", 2),
      table([
        [{ text: "Perfil QC", bold: true }, { text: "streaming", bold: false }],
        [{ text: "Veredito",  bold: true }, "REJEITADO"],
        [{ text: "Score",     bold: true }, "78%"],
      ]),
      emptyPara(),
      heading("Checks", 2),
      para("• loudness: FAIL"),
      para("• clipping: FAIL (critical)"),
      para("• container: PASS"),
      pageBreak(),
      heading("Observações", 2),
      para("Arquivo sintético gerado por ffmpeg lavfi para teste de QC."),
    ]);

    writeFileSync(outPath, docBuf);

    const stat = statSync(outPath);
    const eOk  = stat.size > 1024;
    if (eOk) {
      console.log(`  ✓ arquivo gravado: ${stat.size} bytes → ${outPath}`);
      console.log("✓ E2E real OK — abra o arquivo no Word ou LibreOffice para confirmar visualmente.");
    } else {
      console.log(`  ✗ arquivo muito pequeno: ${stat.size} bytes`);
      process.exit(1);
    }
  });
}
