// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke PDF Writer (Onda U-5-C)
//
//  Valida buildLaudo() com dados sintéticos (sem I/O real).
//
//  Dois modos:
//    Sem args   → LÓGICO. Verifica estrutura PDF + conteúdo.
//    Com args   → E2E REAL. Grava laudos em disco para inspeção visual.
//      node smoke-pdf.js /tmp/laudo_tv.pdf /tmp/laudo_cinema.pdf
// ═══════════════════════════════════════════════════════════════════

import { buildLaudo }   from './src/qc/reports/pdf-writer.js';
import { PROFILES }     from './src/qc/presets/qcProfiles.js';

// ─── helpers ────────────────────────────────────────────────────────
let pass = 0, fail = 0;
function ok(label) { pass++; console.log(`  ✓ ${label}`); }
function ko(label, d = '') { fail++; console.log(`  ✗ ${label}${d ? `  →  ${d}` : ''}`); }
function check(label, cond, d = '') { cond ? ok(label) : ko(label, d); }
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 52 - t.length))}`); }

// ─── Dados sintéticos (reutiliza shapes do smoke-ficha.js) ──────────
const heavyChecks = [
  { id: 'loudness',    cat: 'Audio',     name: 'Loudness (EBU R128)',       result: 'fail', value: '-18 LUFS',   expected: '-20 +-3 LUFS',  detail: '',                        severity: 'normal' },
  { id: 'true_peak',   cat: 'Audio',     name: 'True Peak',                 result: 'fail', value: '-0.5 dBTP',  expected: '<= -3 dBTP',    detail: 'Pico acima do limite',    severity: 'critical' },
  { id: 'black',       cat: 'Video',     name: 'Quadros negros',            result: 'pass', value: '0 eventos',  expected: '--',            detail: '',                        severity: 'normal' },
  { id: 'freeze',      cat: 'Video',     name: 'Freeze de video',           result: 'pass', value: '0 eventos',  expected: '--',            detail: '',                        severity: 'normal' },
  { id: 'interlace',   cat: 'Video',     name: 'Interlacement',             result: 'info', value: 'Progressivo',expected: 'Progressivo',  detail: '',                        severity: 'normal' },
  { id: 'signalstats', cat: 'Video',     name: 'Signal stats (brng)',       result: 'pass', value: '0%',         expected: '<= 0%',         detail: '',                        severity: 'normal' },
  { id: 'gop',         cat: 'Video',     name: 'GOP size',                  result: 'pass', value: '1 frame',    expected: 'intraframe',    detail: '',                        severity: 'normal' },
  { id: 'silence',     cat: 'Audio',     name: 'Silencio prolongado',       result: 'pass', value: '0 eventos',  expected: '--',            detail: '',                        severity: 'normal' },
  { id: 'clipping',    cat: 'Audio',     name: 'Clipping de audio',         result: 'pass', value: '0 amostras', expected: '--',            detail: '',                        severity: 'normal' },
  { id: 'container',   cat: 'Container', name: 'Container e streams',       result: 'pass', value: 'matroska',   expected: 'matroska',      detail: '',                        severity: 'normal' },
];

const cinematecaChecks = [
  { id: 'cb_container', cat: 'Cinemateca', name: 'Container obrigatorio', result: 'pass', value: 'matroska', expected: 'Matroska MKV', detail: '', severity: 'normal' },
  { id: 'cb_ffv1',      cat: 'Cinemateca', name: 'FFV1 versao 3 intraframe', result: 'warn', value: 'FFV1 long_name: N/A', expected: 'FFV1 v3 -g 1', detail: 'Confirmar manualmente', severity: 'normal' },
  { id: 'cb_depth',     cat: 'Cinemateca', name: 'Profundidade de cor',    result: 'pass', value: 'yuv420p10le 10 bits', expected: '>= 10 bits', detail: '', severity: 'normal' },
  { id: 'cb_res',       cat: 'Cinemateca', name: 'Resolucao minima',       result: 'pass', value: '1920x1080', expected: '>= 1920x1080', detail: '', severity: 'normal' },
  { id: 'cb_acodec',    cat: 'Cinemateca', name: 'Codec audio (FLAC)',     result: 'pass', value: 'flac', expected: 'FLAC sem compressao', detail: '', severity: 'normal' },
  { id: 'cb_forms',     cat: 'Cinemateca', name: 'Formularios obrigatorios', result: 'info', value: 'Ficha Tecnica + Cadastro', expected: 'cinemateca.org.br', detail: '', severity: 'normal' },
  { id: 'cb_laudo',     cat: 'Cinemateca', name: 'Laudo Ancine',           result: 'info', value: 'Longa: R$4.375,00', expected: 'deposito@cinemateca.org.br', detail: '', severity: 'normal' },
];

const resultTV = {
  allChecks: [...heavyChecks, ...cinematecaChecks],
  summary: { verdict: 'CONDICIONAL', score: 72, total: 17, fails: 2, crits: 1, warns: 1, passes: 10, infos: 3 },
  meta: { filePath: '/Volumes/Archive/mare_viva_matriz_tv.mkv', profileKey: 'CINEMATECA TV' },
};

const resultAprovado = {
  allChecks: heavyChecks.filter(c => c.result !== 'fail').map(c => ({ ...c, result: c.result === 'fail' ? 'pass' : c.result })),
  summary: { verdict: 'APROVADO', score: 98, total: 10, fails: 0, crits: 0, warns: 0, passes: 9, infos: 1 },
  meta: { filePath: '/Volumes/Archive/arquivo_ok.mov', profileKey: 'STREAMING' },
};

const resultRejeitado = {
  allChecks: heavyChecks,
  summary: { verdict: 'REJEITADO', score: 42, total: 10, fails: 3, crits: 2, warns: 0, passes: 6, infos: 1 },
  meta: { filePath: '/Volumes/Archive/arquivo_ruim.mov', profileKey: 'BROADCAST PAL' },
};

const metadata = {
  format: { filename: '/Volumes/Archive/mare_viva_matriz_tv.mkv', format_name: 'matroska,webm', format_long_name: 'Matroska / WebM', duration: '5124.5', bit_rate: '620000000' },
  video:  { codec_name: 'ffv1', codec_long_name: 'FFmpeg video codec 1', width: 1920, height: 1080, r_frame_rate: '30000/1001', pix_fmt: 'yuv420p10le' },
  audio:  [{ codec_name: 'flac', sample_rate: '48000', channels: 2, bits_per_raw_sample: '24' }],
};

const obraInfo = {
  titulo:  'Mare Viva, Mare Morta',
  diretor: 'Claudia Daibert',
};

// ─── Geração dos buffers ─────────────────────────────────────────────
const [outTV, outCinema, outAprov] = process.argv.slice(2);
console.log('ARGO QC — Smoke PDF Writer (U-5-C)');
if (!outTV) console.log('Para E2E: node smoke-pdf.js /tmp/tv.pdf /tmp/cinema.pdf /tmp/aprovado.pdf\n');

let bufTV, bufAprov, bufRej, bufEmpty, bufNull;

try {
  bufTV    = buildLaudo({ result: resultTV,        metadata, profile: PROFILES.cinemateca_tv, obraInfo });
  bufAprov = buildLaudo({ result: resultAprovado,  metadata: {}, profile: PROFILES.streaming });
  bufRej   = buildLaudo({ result: resultRejeitado, metadata, profile: PROFILES.broadcast_pal, obraInfo });
  bufEmpty = buildLaudo({ result: { allChecks: [], summary: {}, meta: {} }, metadata: {}, profile: PROFILES.youtube });
  bufNull  = buildLaudo({ result: undefined, metadata: undefined, profile: undefined });
} catch (e) {
  ko('buildLaudo nao lancou excecao', e.message);
  process.exit(1);
}

// ── 1. Retorno Buffer ───────────────────────────────────────────────
section('1. Retorno: Buffer valido');
check('TV: retorna Buffer',         Buffer.isBuffer(bufTV),    `tipo: ${typeof bufTV}`);
check('TV: tamanho > 1 KB',         bufTV.length > 1024,       `${bufTV.length} bytes`);
check('APROVADO: retorna Buffer',   Buffer.isBuffer(bufAprov));
check('REJEITADO: retorna Buffer',  Buffer.isBuffer(bufRej));
check('Vazio: retorna Buffer',      Buffer.isBuffer(bufEmpty));
check('Undefined: retorna Buffer',  Buffer.isBuffer(bufNull));

// ── 2. Estrutura PDF ────────────────────────────────────────────────
section('2. Estrutura PDF');
for (const [lbl, buf] of [['TV', bufTV], ['APROVADO', bufAprov], ['REJEITADO', bufRej]]) {
  const pdf = buf.toString('latin1');
  check(`${lbl}: magic %PDF-1.4`,         pdf.startsWith('%PDF-1.4'));
  check(`${lbl}: %%EOF presente`,         pdf.includes('%%EOF'));
  check(`${lbl}: xref presente`,          pdf.includes('\nxref\n'));
  check(`${lbl}: startxref presente`,     pdf.includes('startxref'));
  check(`${lbl}: /Catalog presente`,      pdf.includes('/Catalog'));
  check(`${lbl}: /Pages presente`,        pdf.includes('/Pages'));
  check(`${lbl}: /Page presente`,         pdf.includes('/Type /Page'));
  check(`${lbl}: Helvetica presente`,     pdf.includes('/Helvetica'));
  check(`${lbl}: Helvetica-Bold presente`,pdf.includes('/Helvetica-Bold'));
  check(`${lbl}: /Length presente`,       pdf.includes('/Length'));
  check(`${lbl}: stream/endstream`,       pdf.includes('stream\n') && pdf.includes('\nendstream'));
}

// ── 3. Conteúdo do laudo TV (CONDICIONAL) ──────────────────────────
section('3. Conteudo laudo TV (CONDICIONAL)');
const pdfTV = bufTV.toString('latin1');
check('TV: "ARGO QC" no cabecalho',         pdfTV.includes('ARGO QC'));
check('TV: "LAUDO DE QUALITY CONTROL"',     pdfTV.includes('LAUDO DE QUALITY CONTROL'));
check('TV: "CONDICIONAL" no veredito',       pdfTV.includes('CONDICIONAL'));
check('TV: score 72 presente',              pdfTV.includes('72'));
check('TV: arquivo .mkv presente',          pdfTV.includes('.mkv'));
check('TV: perfil "CINEMATECA TV"',         pdfTV.includes('CINEMATECA TV'));
check('TV: "FALHA" (fail label)',           pdfTV.includes('FALHA'));
check('TV: "AVISO" (warn label)',           pdfTV.includes('AVISO'));
check('TV: "CRIT" (critical flag)',         pdfTV.includes('CRIT'));
check('TV: "OK" (pass label)',              pdfTV.includes('OK'));
check('TV: "INFO" (info label)',            pdfTV.includes('INFO'));
check('TV: rodape "ARGO QC v0.2.0"',        pdfTV.includes('ARGO QC v0.2.0'));
check('TV: obraInfo diretor presente',      pdfTV.includes('Daibert'));

// ── 4. Conteúdo por veredito ────────────────────────────────────────
section('4. Conteudo por veredito');
const pdfA = bufAprov.toString('latin1');
const pdfR = bufRej.toString('latin1');
check('APROVADO: "APROVADO" presente',      pdfA.includes('APROVADO'));
check('APROVADO: score 98 presente',        pdfA.includes('98'));
check('APROVADO: "STREAMING"',              pdfA.includes('STREAMING'));
check('REJEITADO: "REJEITADO" presente',    pdfR.includes('REJEITADO'));
check('REJEITADO: score 42 presente',       pdfR.includes('42'));
check('REJEITADO: "BROADCAST PAL"',         pdfR.includes('BROADCAST PAL'));

// ── 5. Edge cases ──────────────────────────────────────────────────
section('5. Edge cases');
const pdfE = bufEmpty.toString('latin1');
check('Vazio: PDF valido (magic)',          pdfE.startsWith('%PDF-1.4'));
check('Vazio: "Nenhum check"',             pdfE.includes('Nenhum'));
check('Undefined: PDF valido (magic)',     bufNull.toString('latin1').startsWith('%PDF-1.4'));

// ── 6. Integridade do /Length ──────────────────────────────────────
section('6. Integridade do /Length no content stream');
// Extrai o valor de /Length e verifica que bate com os bytes do stream
for (const [lbl, buf] of [['TV', bufTV], ['APROVADO', bufAprov]]) {
  const raw = buf.toString('latin1');
  const lenMatch = raw.match(/\/Length\s+(\d+)/);
  if (!lenMatch) { ko(`${lbl}: /Length encontrado`); continue; }
  const declaredLen = parseInt(lenMatch[1]);
  const streamStart = raw.indexOf('stream\n');
  const streamEnd   = raw.indexOf('\nendstream');
  if (streamStart < 0 || streamEnd < 0) { ko(`${lbl}: stream delimiters`); continue; }
  const actualLen = streamEnd - (streamStart + 7); // 7 = len('stream\n')
  check(`${lbl}: /Length (${declaredLen}) bate com bytes reais (${actualLen})`,
    declaredLen === actualLen, `declarado ${declaredLen} vs real ${actualLen}`);
}

// ── Resultado ──────────────────────────────────────────────────────
console.log(`\n${'═'.repeat(56)}`);
console.log(`RESULTADO LOGICO: ${pass}/${pass + fail} testes OK`);
if (fail > 0) { console.log(`FALHAS: ${fail}`); process.exit(1); }
console.log('✓ pdf-writer.js validado — todos os checks passaram');

// ════════════════════════════════════════════════════════════════════
//  MODO E2E REAL
// ════════════════════════════════════════════════════════════════════
if (outTV || outCinema || outAprov) {
  import('node:fs').then(({ writeFileSync, statSync }) => {
    const pairs = [];
    if (outTV)     pairs.push([outTV,     bufTV,    'TV (CONDICIONAL)']);
    if (outCinema) pairs.push([outCinema, bufRej,   'Cinema/Rej (REJEITADO)']);
    if (outAprov)  pairs.push([outAprov,  bufAprov, 'Aprovado (APROVADO)']);

    let e2eOk = true;
    for (const [path, buf, lbl] of pairs) {
      writeFileSync(path, buf);
      const size = statSync(path).size;
      if (size > 1024) {
        console.log(`  ✓ E2E ${lbl}: ${size} bytes → ${path}`);
      } else {
        console.log(`  ✗ E2E ${lbl}: arquivo pequeno demais (${size} bytes)`);
        e2eOk = false;
      }
    }
    if (e2eOk) console.log('\n✓ E2E OK — abra os .pdf no Preview ou Acrobat para inspecao visual.');
    else process.exit(1);
  });
}
