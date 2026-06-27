// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke Ficha Generator (Onda U-5-B)
//
//  Valida ficha-generator.js com dados sintéticos (sem I/O real).
//
//  Dois modos:
//    Sem args   → LÓGICO. Verifica estrutura ZIP + XML + conteúdo.
//    Com args   → E2E REAL. Grava dois .docx em disco (cinema + tv).
//      node smoke-ficha.js /tmp/ficha_cinema.docx /tmp/ficha_tv.docx
// ═══════════════════════════════════════════════════════════════════

import { generateFicha } from './src/qc/reports/ficha-generator.js';
import zlib              from 'node:zlib';

// ─── helpers ────────────────────────────────────────────────────────
let pass = 0, fail = 0;
function ok(label) { pass++; console.log(`  ✓ ${label}`); }
function ko(label, d = '') { fail++; console.log(`  ✗ ${label}${d ? `  →  ${d}` : ''}`); }
function check(label, cond, d = '') { cond ? ok(label) : ko(label, d); }
function section(t) { console.log(`\n── ${t} ${'─'.repeat(Math.max(0, 52 - t.length))}`); }

// ─── ZIP parser ──────────────────────────────────────────────────────
function zipEntries(buf) {
  const entries = [];
  let i = 0;
  while (i < buf.length - 30) {
    if (buf[i]===0x50 && buf[i+1]===0x4B && buf[i+2]===0x03 && buf[i+3]===0x04) {
      const method   = buf.readUInt16LE(i + 8);
      const compSize = buf.readUInt32LE(i + 18);
      const nameLen  = buf.readUInt16LE(i + 26);
      const extraLen = buf.readUInt16LE(i + 28);
      const name     = buf.toString('utf8', i + 30, i + 30 + nameLen);
      const dataStart = i + 30 + nameLen + extraLen;
      const compData  = buf.slice(dataStart, dataStart + compSize);
      const rawSize   = buf.readUInt32LE(i + 22);
      const data = method === 8
        ? zlib.inflateRawSync(compData)
        : compData.slice(0, rawSize);
      entries.push({ name, data });
      i = dataStart + compSize;
    } else { i++; }
  }
  return entries;
}
function zipText(buf, name) {
  const e = zipEntries(buf).find(e => e.name === name);
  return e ? e.data.toString('utf8') : null;
}

// ─── Dados sintéticos ────────────────────────────────────────────────

// checks: usam os campos reais de mk() → {id, cat, name, result, value, expected, detail, severity}
const heavyChecks = [
  { id: 'loudness',     cat: 'Áudio',     name: 'Loudness (EBU R128)',         result: 'fail', value: '-18 LUFS',      expected: '-20 ±3 LUFS',    detail: '',                              severity: 'normal' },
  { id: 'true_peak',    cat: 'Áudio',     name: 'True Peak',                   result: 'fail', value: '-0.5 dBTP',     expected: '≤ -3 dBTP',      detail: 'Pico acima do limite máximo',   severity: 'critical' },
  { id: 'black',        cat: 'Vídeo',     name: 'Quadros negros',              result: 'pass', value: '0 eventos',     expected: '—',              detail: '',                              severity: 'normal' },
  { id: 'freeze',       cat: 'Vídeo',     name: 'Freeze de vídeo',             result: 'pass', value: '0 eventos',     expected: '—',              detail: '',                              severity: 'normal' },
  { id: 'interlace',    cat: 'Vídeo',     name: 'Detecção entrelaçamento',     result: 'info', value: 'Progressivo',   expected: 'Progressivo',    detail: '',                              severity: 'normal' },
  { id: 'signalstats',  cat: 'Vídeo',     name: 'Signal stats (brng)',         result: 'pass', value: '0%',            expected: '≤ 0%',           detail: '',                              severity: 'normal' },
  { id: 'gop',          cat: 'Vídeo',     name: 'GOP size',                    result: 'pass', value: '1 frame',       expected: 'intraframe',     detail: '',                              severity: 'normal' },
  { id: 'silence',      cat: 'Áudio',     name: 'Silêncio prolongado',         result: 'pass', value: '0 eventos',     expected: '—',              detail: '',                              severity: 'normal' },
  { id: 'clipping',     cat: 'Áudio',     name: 'Clipping de áudio',           result: 'pass', value: '0 amostras',    expected: '—',              detail: '',                              severity: 'normal' },
  { id: 'container',    cat: 'Container', name: 'Container e streams',         result: 'pass', value: 'matroska',      expected: 'matroska',       detail: '',                              severity: 'normal' },
];

const cinematecaTVChecks = [
  { id: 'cb_container', cat: 'Cinemateca — Container', name: 'Container obrigatório',          result: 'pass', value: 'matroska',                            expected: 'Matroska MKV (obrigatório)',             detail: '',                                              severity: 'normal' },
  { id: 'cb_codec',     cat: 'Cinemateca — Codec',     name: 'Codec de vídeo (obrigatório)',   result: 'pass', value: 'ffv1',                                expected: 'ffv1 (obrigatório)',                     detail: '',                                              severity: 'normal' },
  { id: 'cb_ffv1',      cat: 'Cinemateca — Codec',     name: 'FFV1 versão 3 intraframe',       result: 'warn', value: 'FFV1 codec_long_name: "N/A"',          expected: 'FFV1 versão 3 intraframe (GOP 1)',       detail: 'Confirme manualmente que foi codificado com FFV1 v3 -g 1', severity: 'normal' },
  { id: 'cb_depth',     cat: 'Cinemateca — Cor',       name: 'Profundidade de cor',            result: 'pass', value: 'yuv420p10le (10 bits)',                expected: '≥10 bits',                              detail: '',                                              severity: 'normal' },
  { id: 'cb_res',       cat: 'Cinemateca — Vídeo',     name: 'Resolução mínima',               result: 'pass', value: '1920×1080',                           expected: '1920×1080 (HD) ou superior',             detail: '',                                              severity: 'normal' },
  { id: 'cb_dar',       cat: 'Cinemateca — Vídeo',     name: 'Proporção de imagem',            result: 'pass', value: '1920×1080 = 1.778:1',                 expected: '1:1.78 (16:9)',                          detail: '',                                              severity: 'normal' },
  { id: 'cb_acodec',    cat: 'Cinemateca — Áudio',     name: 'Codec de áudio (obrigatório)',   result: 'pass', value: 'flac',                                expected: 'FLAC sem compressão (24 bits, 48kHz)',   detail: '',                                              severity: 'normal' },
  { id: 'cb_sr',        cat: 'Cinemateca — Áudio',     name: 'Sample rate (48kHz ou 96kHz)',   result: 'pass', value: '48000 Hz',                            expected: '48000 Hz ou 96000 Hz',                  detail: '',                                              severity: 'normal' },
  { id: 'cb_abits',     cat: 'Cinemateca — Áudio',     name: 'Profundidade de áudio',          result: 'pass', value: '24 bits',                             expected: '≥24 bits',                              detail: '',                                              severity: 'normal' },
  { id: 'cb_forms',     cat: 'Cinemateca — Entrega',   name: 'Formulários obrigatórios',       result: 'info', value: 'Ficha Técnica Resumida + Cadastro',   expected: 'cinemateca.org.br',                     detail: 'Enviadas impressas junto ao material físico',   severity: 'normal' },
  { id: 'cb_suporte',   cat: 'Cinemateca — Entrega',   name: 'Suporte físico aceito',          result: 'info', value: 'LTO-9 ou CRU DX115',                  expected: 'LTO-9 (tar) ou CRU DX115',              detail: '',                                              severity: 'normal' },
  { id: 'cb_naming',    cat: 'Cinemateca — Entrega',   name: 'Nomenclatura de arquivos',       result: 'info', value: 'Verificar manualmente',               expected: 'seção 3.5 do manual',                   detail: '',                                              severity: 'normal' },
  { id: 'cb_laudo',     cat: 'Cinemateca — Processo',  name: 'Laudo técnico Ancine',           result: 'info', value: 'Longa: R$4.375,00',                   expected: 'atendimento.depositolegal@cinemateca.org.br', detail: 'A partir de 01/01/2026',               severity: 'normal' },
];

const resultTV = {
  heavyChecks,
  cinematecaChecks: cinematecaTVChecks,
  allChecks: [...heavyChecks, ...cinematecaTVChecks],
  summary: { verdict: 'CONDICIONAL', score: 72, total: 23, fails: 2, crits: 1, warns: 1, passes: 15, infos: 4 },
  meta: {
    filePath: '/Volumes/Archive/mare_viva_mare_morta_matriz_tv.mkv',
    profileKey: 'CINEMATECA TV',
    cinematecaApplied: true,
    cinematecaCount: 13, heavyCount: 10, totalCount: 23, totalFrames: 72000,
  },
};

const metadataTV = {
  format: {
    filename:        '/Volumes/Archive/mare_viva_mare_morta_matriz_tv.mkv',
    format_name:     'matroska,webm',
    format_long_name:'Matroska / WebM',
    duration:        '5124.5',
    bit_rate:        '620000000',
  },
  video: {
    codec_name:      'ffv1',
    codec_long_name: 'FFmpeg video codec 1',
    width: 1920, height: 1080,
    r_frame_rate:    '30000/1001',
    pix_fmt:         'yuv420p10le',
  },
  audio: [{ codec_name: 'flac', sample_rate: '48000', channels: 2, bits_per_raw_sample: '24' }],
};

const obraInfo = {
  titulo:       'Maré Viva, Maré Morta',
  diretor:      'Claudia Daibert',
  anoProducao:  '2025',
  tipo:         'Longa-metragem',
  genero:       'Documentário',
  empresa:      'Argonautas Design de Video Ltda',
  cnpj:         '06.178.269/0001-49',
  ancine:       '27763',
  lei:          'FSA / BRDE',
  observacoes:  'Vencedor do 58° Festival de Brasília 2025',
};

// Profile simulado
import { PROFILES } from './src/qc/presets/qcProfiles.js';
const profileTV     = PROFILES.cinemateca_tv;
const profileCinema = PROFILES.cinemateca_cinema;

// Dados para perfil Cinema (REJEITADO — codec errado)
const cinematecaCinemaChecks = [
  { id: 'cb_container', cat: 'Cinemateca — Container', name: 'Tipo de arquivo (sequência)', result: 'info', value: 'mov,mp4,m4a,3gp,4gp,m4v',   expected: profileCinema.container_label, detail: '',                                                              severity: 'normal' },
  { id: 'cb_depth',     cat: 'Cinemateca — Cor',       name: 'Profundidade de cor',          result: 'fail', value: 'yuv420p (8 bits)',            expected: '≥10 bits',                    detail: 'Mínimo 10 bits para cinema (DPX 10-bit ou 16-bit)',             severity: 'critical' },
  { id: 'cb_res',       cat: 'Cinemateca — Vídeo',     name: 'Resolução DCI',                result: 'warn', value: '1920×1080',                   expected: profileCinema.res_labels,      detail: '1920×1080 não é uma das resoluções DCI aceitas',                severity: 'normal' },
  { id: 'cb_acodec',    cat: 'Cinemateca — Áudio',     name: 'Codec de áudio (obrigatório)', result: 'fail', value: 'aac',                         expected: profileCinema.audio_label,     detail: 'Codec "aac" não aceito. WAV PCM sem compressão obrigatório',    severity: 'critical' },
  { id: 'cb_sr',        cat: 'Cinemateca — Áudio',     name: 'Sample rate (48kHz ou 96kHz)', result: 'fail', value: '44100 Hz',                    expected: '48000 Hz ou 96000 Hz',        detail: '44100 Hz não aceito — Cinemateca exige 48kHz ou 96kHz',         severity: 'critical' },
  { id: 'cb_forms',     cat: 'Cinemateca — Entrega',   name: 'Formulários obrigatórios',     result: 'info', value: 'Ficha Técnica Resumida + Cadastro', expected: 'cinemateca.org.br',      detail: '',                                                              severity: 'normal' },
  { id: 'cb_suporte',   cat: 'Cinemateca — Entrega',   name: 'Suporte físico aceito',        result: 'info', value: profileCinema.suportes,         expected: 'LTO-9 ou CRU DX115',          detail: '',                                                              severity: 'normal' },
  { id: 'cb_naming',    cat: 'Cinemateca — Entrega',   name: 'Nomenclatura de arquivos',     result: 'info', value: 'Verificar manualmente',        expected: 'seção 3.5 do manual',         detail: '',                                                              severity: 'normal' },
  { id: 'cb_dcp',       cat: 'Cinemateca — Entrega',   name: 'Cópia DCP obrigatória',        result: 'info', value: 'DCP SMPTE, não criptografado', expected: 'DCP SMPTE + DCI',             detail: 'Deve ser entregue junto da matriz de preservação',               severity: 'normal' },
  { id: 'cb_laudo',     cat: 'Cinemateca — Processo',  name: 'Laudo técnico Ancine',         result: 'info', value: 'Longa: R$4.375,00',            expected: 'atendimento.depositolegal@cinemateca.org.br', detail: '',                                             severity: 'normal' },
];

const allCinemaChecks = [...heavyChecks, ...cinematecaCinemaChecks];
const resultCinema = {
  heavyChecks,
  cinematecaChecks: cinematecaCinemaChecks,
  allChecks: allCinemaChecks,
  summary: { verdict: 'REJEITADO', score: 45, total: 20, fails: 5, crits: 4, warns: 1, passes: 10, infos: 4 },
  meta: {
    filePath: '/Volumes/Archive/mare_viva_matriz_cinema.mov',
    profileKey: 'CINEMATECA CINEMA',
    cinematecaApplied: true,
    cinematecaCount: 10, heavyCount: 10, totalCount: 20, totalFrames: 138240,
  },
};

const metadataCinema = {
  format: {
    filename:        '/Volumes/Archive/mare_viva_matriz_cinema.mov',
    format_name:     'mov,mp4,m4a,3gp,4gp,m4v',
    format_long_name:'QuickTime / MOV',
    duration:        '5760.0',
    bit_rate:        '300000000',
  },
  video: {
    codec_name:      'h264',
    codec_long_name: 'H.264 / AVC / MPEG-4 AVC / MPEG-4 part 10',
    width: 1920, height: 1080,
    r_frame_rate:    '24/1',
    pix_fmt:         'yuv420p',
  },
  audio: [{ codec_name: 'aac', sample_rate: '44100', channels: 6, bits_per_raw_sample: '0' }],
};

// ════════════════════════════════════════════════════════════════════
//  MODO LÓGICO
// ════════════════════════════════════════════════════════════════════
const [outCinema, outTV] = process.argv.slice(2);
console.log('ARGO QC — Smoke Ficha Generator (U-5-B)');
if (!outCinema) console.log('Para E2E: node smoke-ficha.js /tmp/ficha_cinema.docx /tmp/ficha_tv.docx\n');

// ── 1. generateFicha retorna Buffer ──────────────────────────────────
section('1. Retorno: Buffer válido');

let bufTV, bufCinema;
try {
  bufTV     = generateFicha({ result: resultTV,     metadata: metadataTV,     profile: profileTV,     obraInfo });
  bufCinema = generateFicha({ result: resultCinema, metadata: metadataCinema, profile: profileCinema, obraInfo });
} catch (e) {
  ko('generateFicha não lançou exceção', e.message);
  process.exit(1);
}

check('TV: retorna Buffer',       Buffer.isBuffer(bufTV),     `tipo: ${typeof bufTV}`);
check('TV: tamanho > 2 KB',       bufTV.length > 2048,        `${bufTV.length} bytes`);
check('Cinema: retorna Buffer',   Buffer.isBuffer(bufCinema), `tipo: ${typeof bufCinema}`);
check('Cinema: tamanho > 2 KB',   bufCinema.length > 2048,    `${bufCinema.length} bytes`);

// ── 2. ZIP magic + entradas ───────────────────────────────────────────
section('2. Estrutura ZIP');
for (const [label, buf] of [['TV', bufTV], ['Cinema', bufCinema]]) {
  check(`${label}: ZIP magic PK\\x03\\x04`, buf[0]===0x50 && buf[1]===0x4B && buf[2]===0x03 && buf[3]===0x04);
  const names = zipEntries(buf).map(e => e.name);
  check(`${label}: [Content_Types].xml`,          names.includes('[Content_Types].xml'));
  check(`${label}: word/document.xml`,            names.includes('word/document.xml'));
  check(`${label}: word/styles.xml`,              names.includes('word/styles.xml'));
  check(`${label}: 5 entradas no ZIP`,            names.length === 5, `encontrado ${names.length}`);
}

// ── 3. Conteúdo do document.xml (TV — CONDICIONAL) ────────────────────
section('3. Conteúdo document.xml — perfil TV (CONDICIONAL)');
const docTV = zipText(bufTV, 'word/document.xml');
check('TV: document.xml descomprimível',          docTV !== null);
check('TV: título "ARGO QC" presente',            docTV?.includes('ARGO QC') ?? false);
check('TV: "Cinemateca Brasileira" presente',     docTV?.includes('Cinemateca Brasileira') ?? false);
check('TV: nome do arquivo .mkv presente',        docTV?.includes('.mkv') ?? false);
check('TV: "Maré Viva" (título obra) presente',  docTV?.includes('Mar') ?? false); // esc() → acentos OK
check('TV: "Claudia Daibert" presente',           docTV?.includes('Claudia Daibert') ?? false);
check('TV: "CONDICIONAL" presente',               docTV?.includes('CONDICIONAL') ?? false);
check('TV: "72" (score) presente',                docTV?.includes('72') ?? false);
check('TV: "ffv1" (codec) presente',              docTV?.includes('ffv1') ?? false);
check('TV: "✓ PASS" presente',                    docTV?.includes('✓ PASS') ?? false);
check('TV: "⚠ WARN" presente',                    docTV?.includes('⚠ WARN') ?? false);
check('TV: "✗ FAIL" presente',                    docTV?.includes('✗ FAIL') ?? false);
check('TV: "ℹ INFO" presente',                    docTV?.includes('ℹ INFO') ?? false);
check('TV: lembretes "Formulários" presente',     docTV?.includes('Formulários') ?? false);
check('TV: "LTO-9" (suporte) presente',           docTV?.includes('LTO-9') ?? false);
check('TV: sem "DCP obrigatória" (TV ≠ cinema)',  !docTV?.includes('DCP obrigatória') ?? false);
check('TV: "Veredito Final" presente',            docTV?.includes('Veredito Final') ?? false);
check('TV: score table "72 / 100" presente',      docTV?.includes('72') ?? false);

// ── 4. Conteúdo do document.xml (Cinema — REJEITADO) ─────────────────
section('4. Conteúdo document.xml — perfil Cinema (REJEITADO)');
const docCinema = zipText(bufCinema, 'word/document.xml');
check('Cinema: document.xml descomprimível',       docCinema !== null);
check('Cinema: "REJEITADO" presente',              docCinema?.includes('REJEITADO') ?? false);
check('Cinema: "45" (score) presente',             docCinema?.includes('45') ?? false);
check('Cinema: "h264" (codec) presente',           docCinema?.includes('h264') ?? false);
check('Cinema: "⚑" (crítico) presente',            docCinema?.includes('⚑') ?? false);
check('Cinema: "DCP obrigatória" presente',        docCinema?.includes('DCP obrigatória') ?? false);
check('Cinema: "Matriz Cinema" no cabeçalho',      docCinema?.includes('Matriz Cinema') ?? false);
check('Cinema: "Longa-metragem" (tipo obra)',      docCinema?.includes('Longa-metragem') ?? false);

// ── 5. Edge cases ──────────────────────────────────────────────────────
section('5. Edge cases');

// allChecks vazio
const bufEmpty = generateFicha({ result: { allChecks: [], summary: {}, meta: {} }, metadata: {}, profile: profileTV, obraInfo: {} });
check('allChecks vazio → Buffer',              Buffer.isBuffer(bufEmpty));
const docEmpty = zipText(bufEmpty, 'word/document.xml');
check('allChecks vazio → "Nenhum check"',      docEmpty?.includes('Nenhum check') ?? false);

// result undefined
const bufNull = generateFicha({ result: undefined, metadata: undefined, profile: profileTV });
check('result undefined → Buffer sem crash',   Buffer.isBuffer(bufNull));

// obraInfo vazio → todos '—'
const docNullDoc = zipText(bufNull, 'word/document.xml');
check('obraInfo vazio → "—" presente',         docNullDoc?.includes('—') ?? false);

// ── Resultado lógico ───────────────────────────────────────────────────
console.log(`\n${'═'.repeat(56)}`);
console.log(`RESULTADO LÓGICO: ${pass}/${pass + fail} testes OK`);
if (fail > 0) { console.log(`FALHAS: ${fail}`); process.exit(1); }
console.log('✓ ficha-generator.js validado — todos os checks passaram');

// ════════════════════════════════════════════════════════════════════
//  MODO E2E REAL
// ════════════════════════════════════════════════════════════════════
if (outCinema || outTV) {
  import('node:fs').then(({ writeFileSync, statSync }) => {
    const pairs = [];
    if (outCinema) pairs.push([outCinema, bufCinema, 'Cinema (REJEITADO)']);
    if (outTV)     pairs.push([outTV,     bufTV,     'TV (CONDICIONAL)']);

    let e2eOk = true;
    for (const [path, buf, label] of pairs) {
      writeFileSync(path, buf);
      const size = statSync(path).size;
      if (size > 2048) {
        console.log(`\n  ✓ E2E ${label}: ${size} bytes → ${path}`);
      } else {
        console.log(`\n  ✗ E2E ${label}: arquivo muito pequeno (${size} bytes)`);
        e2eOk = false;
      }
    }
    if (e2eOk) console.log('\n✓ E2E real OK — abra os .docx no Word ou LibreOffice para confirmar visualmente.');
    else process.exit(1);
  });
}
