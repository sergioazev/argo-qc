// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke Export (Onda U-5-D)
//
//  Valida o pipeline completo de exportação:
//    ficha-generator.js → .docx (ZIP válido) → textutil -info
//    → LibreOffice → .pdf  (se soffice disponível)
//
//  Dois blocos:
//
//    A) SEMPRE: gera DOCX (TV + Cinema), valida estrutura ZIP,
//       grava em /tmp e verifica com textutil -info que o macOS
//       reconhece como "Office Open XML format".
//
//    B) CONDICIONAL: se soffice for encontrado nos paths padrão,
//       converte DOCX → PDF (headless) e valida o PDF resultante.
//       Se não encontrado → SKIP com instruções de instalação.
//
//  node smoke-export.js              → modo padrão (/tmp automático)
//  node smoke-export.js /outro/dir   → grava DOCXs e PDFs nesse diretório
// ═══════════════════════════════════════════════════════════════════

import { generateFicha }    from './src/qc/reports/ficha-generator.js';
import { PROFILES }         from './src/qc/presets/qcProfiles.js';
import { execFileSync }     from 'node:child_process';
import { writeFileSync, statSync, existsSync } from 'node:fs';
import { join }             from 'node:path';
import zlib                 from 'node:zlib';

// ─── helpers ────────────────────────────────────────────────────────
let pass = 0, fail = 0, skipped = 0;
function ok(label)  { pass++; console.log(`  ✓ ${label}`); }
function ko(label, d = '') { fail++; console.log(`  ✗ ${label}${d ? `  →  ${d}` : ''}`); }
function sk(label)  { skipped++; console.log(`  ○ SKIP  ${label}`); }
function check(label, cond, d = '') { cond ? ok(label) : ko(label, d); }
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 52 - t.length))}`); }

// ─── ZIP parser (igual ao smoke-ficha.js) ───────────────────────────
function zipEntries(buf) {
  const entries = [];
  let i = 0;
  while (i < buf.length - 30) {
    if (buf[i]===0x50 && buf[i+1]===0x4B && buf[i+2]===0x03 && buf[i+3]===0x04) {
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
    } else { i++; }
  }
  return entries;
}

// ─── Detecta soffice (LibreOffice) ──────────────────────────────────
function findSoffice() {
  const candidates = [
    '/Applications/LibreOffice.app/Contents/MacOS/soffice',
    '/usr/bin/soffice',
    '/usr/local/bin/soffice',
    '/opt/homebrew/bin/soffice',
    'soffice',  // PATH
  ];
  for (const p of candidates) {
    try {
      execFileSync(p === 'soffice' ? 'which' : 'test',
        p === 'soffice' ? ['soffice'] : ['-f', p],
        { stdio: 'pipe' });
      return p;
    } catch { /* não encontrado */ }
  }
  return null;
}

// ─── Dados sintéticos ────────────────────────────────────────────────
const heavyChecks = [
  { id: 'loudness',  cat: 'Audio', name: 'Loudness (EBU R128)', result: 'fail', value: '-18 LUFS',    expected: '-20 +-3 LUFS', detail: '',                     severity: 'normal'   },
  { id: 'clipping',  cat: 'Audio', name: 'True Peak',           result: 'fail', value: '-0.5 dBTP',   expected: '<= -3 dBTP',   detail: 'Pico acima do limite', severity: 'critical' },
  { id: 'black',     cat: 'Video', name: 'Quadros negros',      result: 'pass', value: '0 eventos',   expected: '--',           detail: '',                     severity: 'normal'   },
  { id: 'container', cat: 'Container', name: 'Container',       result: 'pass', value: 'matroska',    expected: 'matroska',     detail: '',                     severity: 'normal'   },
];

const resultTV = {
  allChecks: heavyChecks,
  summary: { verdict: 'CONDICIONAL', score: 72, total: 4, fails: 2, crits: 1, warns: 0, passes: 2, infos: 0 },
  meta: { filePath: '/Volumes/Archive/mare_viva_matriz.mkv', profileKey: 'CINEMATECA TV' },
};

const resultCinema = {
  allChecks: heavyChecks,
  summary: { verdict: 'REJEITADO', score: 40, total: 4, fails: 2, crits: 2, warns: 0, passes: 2, infos: 0 },
  meta: { filePath: '/Volumes/Archive/mare_viva_cinema.mov', profileKey: 'CINEMATECA CINEMA' },
};

const metadata = {
  format: { filename: '/Volumes/Archive/mare_viva_matriz.mkv', format_name: 'matroska,webm', format_long_name: 'Matroska / WebM', duration: '5124.5', bit_rate: '620000000' },
  video:  { codec_name: 'ffv1', width: 1920, height: 1080, r_frame_rate: '30000/1001', pix_fmt: 'yuv420p10le' },
  audio:  [{ codec_name: 'flac', sample_rate: '48000', channels: 2, bits_per_raw_sample: '24' }],
};

const obraInfo = {
  titulo: 'Mare Viva, Mare Morta', diretor: 'Claudia Daibert',
  anoProducao: '2025', tipo: 'Longa-metragem', genero: 'Documentario',
  empresa: 'Argonautas Design de Video Ltda', cnpj: '06.178.269/0001-49',
};

const outDir = process.argv[2] || '/tmp';
const pathTV     = join(outDir, 'argo_export_tv.docx');
const pathCinema = join(outDir, 'argo_export_cinema.docx');
const pdfTV      = join(outDir, 'argo_export_tv.pdf');
const pdfCinema  = join(outDir, 'argo_export_cinema.pdf');

console.log('ARGO QC — Smoke Export (U-5-D)');
console.log(`Diretório de saída: ${outDir}\n`);

// ════════════════════════════════════════════════════════════════════
//  BLOCO A — Geração e validação DOCX (sempre)
// ════════════════════════════════════════════════════════════════════

section('A.1  Geração de DOCX');

let bufTV, bufCinema;
try {
  bufTV     = generateFicha({ result: resultTV,     metadata, profile: PROFILES.cinemateca_tv,     obraInfo });
  bufCinema = generateFicha({ result: resultCinema, metadata, profile: PROFILES.cinemateca_cinema, obraInfo });
  ok('generateFicha TV sem excecao');
  ok('generateFicha Cinema sem excecao');
} catch (e) {
  ko('generateFicha sem excecao', e.message);
  process.exit(1);
}

check('TV: retorna Buffer',     Buffer.isBuffer(bufTV));
check('TV: tamanho > 2 KB',     bufTV.length > 2048, `${bufTV.length} bytes`);
check('Cinema: retorna Buffer', Buffer.isBuffer(bufCinema));
check('Cinema: tamanho > 2 KB',bufCinema.length > 2048, `${bufCinema.length} bytes`);

section('A.2  Estrutura ZIP do DOCX');

for (const [lbl, buf] of [['TV', bufTV], ['Cinema', bufCinema]]) {
  const names = zipEntries(buf).map(e => e.name);
  check(`${lbl}: ZIP magic PK\\x03\\x04`, buf[0]===0x50 && buf[1]===0x4B && buf[2]===0x03 && buf[3]===0x04);
  check(`${lbl}: [Content_Types].xml`,   names.includes('[Content_Types].xml'));
  check(`${lbl}: word/document.xml`,     names.includes('word/document.xml'));
  check(`${lbl}: word/styles.xml`,       names.includes('word/styles.xml'));
  check(`${lbl}: 5 entradas no ZIP`,     names.length === 5, `encontrado ${names.length}`);
}

section('A.3  Conteúdo word/document.xml');

for (const [lbl, buf, verdict] of [['TV', bufTV, 'CONDICIONAL'], ['Cinema', bufCinema, 'REJEITADO']]) {
  const docEntry = zipEntries(buf).find(e => e.name === 'word/document.xml');
  const xml = docEntry?.data.toString('utf8') ?? '';
  check(`${lbl}: document.xml descomprimivel`, xml.length > 0, `${xml.length} chars`);
  check(`${lbl}: "ARGO QC" presente`,         xml.includes('ARGO QC'));
  check(`${lbl}: "${verdict}" presente`,       xml.includes(verdict));
  check(`${lbl}: dados da obra presentes`,     xml.includes('Daibert'));
  check(`${lbl}: specs tecnicas (ffv1)`,       xml.includes('ffv1'));
}

section('A.4  Gravação em /tmp + textutil -info');

let textutilAvailable = false;
try {
  execFileSync('which', ['textutil'], { stdio: 'pipe' });
  textutilAvailable = true;
} catch { /* textutil nao encontrado */ }

for (const [lbl, buf, path] of [['TV', bufTV, pathTV], ['Cinema', bufCinema, pathCinema]]) {
  try {
    writeFileSync(path, buf);
    const size = statSync(path).size;
    check(`${lbl}: .docx gravado em disco`, size === buf.length, `${size} bytes`);
  } catch (e) {
    ko(`${lbl}: .docx gravado em disco`, e.message);
    continue;
  }

  if (textutilAvailable) {
    try {
      const info = execFileSync('textutil', ['-info', path], { encoding: 'utf8' });
      check(`${lbl}: textutil reconhece "Office Open XML"`, info.includes('Office Open XML'), info.trim().split('\n')[1] || '');
      check(`${lbl}: textutil mostra conteudo`,             info.includes('Contents:'));
    } catch (e) {
      ko(`${lbl}: textutil -info`, e.message);
    }
  } else {
    sk(`${lbl}: textutil -info (textutil nao encontrado)`);
  }
}

// ════════════════════════════════════════════════════════════════════
//  BLOCO B — Conversão DOCX → PDF via LibreOffice (condicional)
// ════════════════════════════════════════════════════════════════════

section('B.1  Detecção do conversor');

const soffice = findSoffice();

if (!soffice) {
  sk('LibreOffice (soffice) nao encontrado');
  sk('Conversao DOCX -> PDF omitida');
  console.log('\n  Para habilitar este bloco, instale LibreOffice:');
  console.log('    brew install --cask libreoffice');
  console.log('  Depois re-execute: node smoke-export.js');
} else {
  ok(`soffice encontrado: ${soffice}`);

  section('B.2  Conversão DOCX → PDF (LibreOffice headless)');

  for (const [lbl, docxPath, pdfPath] of [
    ['TV',     pathTV,     pdfTV],
    ['Cinema', pathCinema, pdfCinema],
  ]) {
    try {
      // LibreOffice converte para o mesmo diretório do input;
      // precisamos mover se outDir for diferente do default.
      execFileSync(soffice, [
        '--headless',
        '--convert-to', 'pdf',
        '--outdir', outDir,
        docxPath,
      ], { stdio: 'pipe', timeout: 60_000 });

      const exists = existsSync(pdfPath);
      check(`${lbl}: PDF criado em disco`, exists);

      if (exists) {
        const size = statSync(pdfPath).size;
        check(`${lbl}: PDF tamanho > 1 KB`, size > 1024, `${size} bytes`);

        // Valida estrutura PDF
        const pdfBuf = new Uint8Array(size);
        const fd = await import('node:fs').then(f => f.openSync(pdfPath, 'r'));
        const { readSync, closeSync } = await import('node:fs');
        readSync(fd, pdfBuf, 0, Math.min(size, 1024), 0);
        closeSync(fd);
        const head = Buffer.from(pdfBuf).toString('latin1', 0, 8);
        check(`${lbl}: PDF magic %PDF`,   head.startsWith('%PDF'));

        const pdfFull = (await import('node:fs')).then(f => f.readFileSync(pdfPath, 'latin1'));
        check(`${lbl}: PDF %%EOF presente`, (await pdfFull).includes('%%EOF'));
      }
    } catch (e) {
      ko(`${lbl}: conversao LibreOffice`, e.message.slice(0, 120));
    }
  }
}

// ─── Resultado ─────────────────────────────────────────────────────
console.log(`\n${'═'.repeat(56)}`);
console.log(`RESULTADO: ${pass}/${pass + fail} testes OK  (${skipped} skipped)`);

if (fail > 0) {
  console.log(`FALHAS: ${fail}`);
  process.exit(1);
}

const skipNote = skipped > 0 ? ` — ${skipped} testes ignorados (LibreOffice ausente)` : '';
console.log(`✓ Smoke Export OK${skipNote}`);
if (existsSync(pathTV))     console.log(`  DOCX TV:     ${pathTV}`);
if (existsSync(pathCinema)) console.log(`  DOCX Cinema: ${pathCinema}`);
if (existsSync(pdfTV))      console.log(`  PDF TV:      ${pdfTV}`);
if (existsSync(pdfCinema))  console.log(`  PDF Cinema:  ${pdfCinema}`);
