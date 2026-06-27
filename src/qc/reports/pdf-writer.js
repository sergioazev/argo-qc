// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — PDF Writer (Onda U-5-C)
//
//  Gera um laudo de QC em PDF de 1 página (A4, 595×842 pt).
//  Zero dependências — usa operadores PDF nativos (ISO 32000).
//
//  Fonts embutidas: Helvetica (F1) e Helvetica-Bold (F2), standard
//  Type1 — não precisam de embedding (disponíveis em todos os viewers).
//
//  Encoding de texto: WinAnsiEncoding + octal-escape para chars > 127.
//  Suporta todos os caracteres PT-BR do range Latin-1 (U+00A0-U+00FF).
//
//  API:
//      buildLaudo({ result, metadata, profile, obraInfo? }) → Buffer
//
//  Entradas:
//      result   — saída de runFullQC: { allChecks, summary, meta }
//      metadata — ffprobe RAW: { format, video, audio[] }
//      profile  — perfil QC (qcProfiles.js)
//      obraInfo — campos da obra (opcionais: titulo, diretor, etc.)
//
//  Saída: Buffer .pdf (A4 portrait)
// ═══════════════════════════════════════════════════════════════════

import { basename } from 'node:path';

// ─── Página A4 e margens ──────────────────────────────────────────
const PW = 595, PH = 842;   // page width / height in points
const ML = 36,  MR = 559;   // left / right margin
const CW = MR - ML;         // content width = 523 pt

// ─── Paleta de cores (valores 0.0–1.0 para operadores PDF) ───────
const C = {
  argoBlue:  [0.122, 0.227, 0.408],  // #1F3A68
  white:     [1,     1,     1    ],
  black:     [0,     0,     0    ],
  dark:      [0.15,  0.15,  0.15 ],
  mid:       [0.4,   0.4,   0.4  ],
  light:     [0.75,  0.75,  0.75 ],
  veryLight: [0.92,  0.92,  0.92 ],
  rowAlt:    [0.965, 0.965, 0.965],
  hdrText:   [0.8,   0.87,  0.96 ],  // light blue for subtext in dark header
};

const VERDICT_FG = {
  APROVADO:    [0.118, 0.518, 0.286],
  CONDICIONAL: [0.624, 0.361, 0.020],
  REJEITADO:   [0.573, 0.169, 0.129],
  CANCELADO:   [0.35,  0.35,  0.35 ],
  ERROR:       [0.35,  0.35,  0.35 ],
};
const VERDICT_BG = {
  APROVADO:    [0.835, 0.961, 0.890],
  CONDICIONAL: [0.996, 0.949, 0.867],
  REJEITADO:   [0.992, 0.898, 0.894],
  CANCELADO:   [0.92,  0.92,  0.92 ],
  ERROR:       [0.92,  0.92,  0.92 ],
};
const RESULT_FG = {
  pass: [0.118, 0.518, 0.286],
  warn: [0.624, 0.361, 0.020],
  fail: [0.573, 0.169, 0.129],
  info: [0.122, 0.322, 0.627],
};
const RESULT_LABEL = { pass: 'OK', warn: 'AVISO', fail: 'FALHA', info: 'INFO' };

// ─── PDF string encoding (WinAnsiEncoding) ────────────────────────
// Converte string JS para literal PDF: (texto com \nnn para chars > 127)
function ps(s) {
  let r = '(';
  for (const ch of String(s ?? '-')) {
    const cp = ch.codePointAt(0);
    if (cp === 40)  { r += '\\(';  continue; }  // (
    if (cp === 41)  { r += '\\)';  continue; }  // )
    if (cp === 92)  { r += '\\\\'; continue; }  // \
    if (cp < 32)    { continue; }                // control chars
    if (cp < 128)   { r += ch;     continue; }  // ASCII direto
    if (cp < 256)   { r += '\\' + cp.toString(8).padStart(3, '0'); continue; } // Latin-1
    // Unicode fora de Latin-1 → fallback ASCII
    const uni = { 0x2014:'-', 0x2013:'-', 0x2018:"'", 0x2019:"'",
                  0x201C:'"', 0x201D:'"', 0x2022:'*', 0x2026:'...',
                  0x00D7:'x', 0x00AB:'"', 0x00BB:'"' };
    r += uni[cp] ?? '?';
  }
  return r + ')';
}

// ─── Truncar texto com reticências ───────────────────────────────
function trunc(s, maxLen) {
  const t = String(s ?? '-');
  return t.length > maxLen ? t.slice(0, maxLen - 1) + '~' : t;
}

// ─── Formatadores ─────────────────────────────────────────────────
function fmtDuration(secs) {
  if (!secs || isNaN(secs)) return '--';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${String(s).padStart(2,'0')}`;
}

function fmtFPS(fpsStr) {
  if (!fpsStr) return '--';
  if (typeof fpsStr === 'number') return `${fpsStr} fps`;
  const [num, den] = String(fpsStr).split('/').map(Number);
  if (!den) return `${num} fps`;
  const v = num / den;
  if (Math.abs(v - 23.976) < 0.01) return '23.976 fps';
  if (Math.abs(v - 29.97)  < 0.01) return '29.97 fps';
  if (Math.abs(v - 59.94)  < 0.01) return '59.94 fps';
  return `${parseFloat(v.toFixed(3))} fps`;
}

function fmtBytes(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '--';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let val = n, i = 0;
  while (val >= 1024 && i < units.length - 1) { val /= 1024; i++; }
  return `${val.toFixed(i === 0 ? 0 : 2)} ${units[i]}`;
}

function fmtBitrate(v) {
  const n = Number(v);
  if (!Number.isFinite(n) || n <= 0) return '--';
  if (n >= 1000000) return `${(n / 1000000).toFixed(2)} Mbps`;
  if (n >= 1000) return `${(n / 1000).toFixed(0)} kbps`;
  return `${n} bps`;
}

function firstDefined(...vals) {
  return vals.find(v => v !== undefined && v !== null && v !== '') ?? '--';
}

function tagValue(tags = {}, keys = []) {
  for (const k of keys) {
    if (tags?.[k] !== undefined && tags[k] !== null && tags[k] !== '') return tags[k];
  }
  return '--';
}

function drawInfoRow(ops, x, y, label, value, maxLen = 30) {
  ops.push(text(x, y, label, 'F2', 6.8, C.mid));
  ops.push(text(x + 54, y, trunc(value, maxLen), 'F1', 6.8, C.dark));
}

function drawAudioLine(ops, x, y, audio, i) {
  const bits = firstDefined(audio.bits_per_raw_sample, audio.bits_per_sample);
  const layout = firstDefined(audio.channel_layout, audio.channels != null ? `${audio.channels}ch` : null);
  const desc = [
    `A${i + 1}`,
    audio.codec_name || '--',
    audio.sample_rate ? `${audio.sample_rate} Hz` : null,
    layout !== '--' ? layout : null,
    bits !== '--' ? `${bits} bit` : null,
    audio.bit_rate ? fmtBitrate(audio.bit_rate) : null,
    tagValue(audio.tags, ['language', 'LANGUAGE']) !== '--' ? tagValue(audio.tags, ['language', 'LANGUAGE']) : null,
  ].filter(Boolean).join('  ');
  ops.push(text(x, y, trunc(desc, 78), 'F1', 6.8, C.dark));
}

// ─── Primitivas de conteúdo PDF ───────────────────────────────────
// Cada função retorna uma string de operadores PDF prontos para
// concatenar no content stream.

function rgb(c) { return `${c[0].toFixed(3)} ${c[1].toFixed(3)} ${c[2].toFixed(3)}`; }

// Retângulo preenchido (x, y = canto inferior esquerdo)
function fillRect(x, y, w, h, color) {
  return `q ${rgb(color)} rg ${x} ${y} ${w} ${h} re f Q`;
}

// Retângulo com borda (sem preenchimento)
function strokeRect(x, y, w, h, color, lw = 0.5) {
  return `q ${rgb(color)} RG ${lw} w ${x} ${y} ${w} ${h} re S Q`;
}

// Linha horizontal
function hline(x1, y, x2, color, lw = 0.5) {
  return `q ${rgb(color)} RG ${lw} w ${x1} ${y} m ${x2} ${y} l S Q`;
}

// Texto em posição absoluta (baseline em y)
function text(x, y, str, font, size, color) {
  return `BT /${font} ${size} Tf ${rgb(color)} rg ${x} ${y} Td ${ps(str)} Tj ET`;
}

// ─── Montagem do PDF binário ──────────────────────────────────────

function assemblePDF(contentStream) {
  // Garante que o content stream é puro ASCII (todos os chars > 127
  // foram escapados em octal por ps()). Pode usar 'utf8' ou 'latin1'.
  const csBytes = Buffer.from(contentStream, 'latin1');
  const csLen   = csBytes.length;

  const objs = [
    // 1 — Catalog
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj',
    // 2 — Pages
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj',
    // 3 — Page
    [
      '3 0 obj',
      '<< /Type /Page /Parent 2 0 R',
      '   /MediaBox [0 0 595 842]',
      '   /Resources << /Font <<',
      '     /F1 4 0 R',
      '     /F2 5 0 R',
      '   >> >>',
      '   /Contents 6 0 R >>',
      'endobj',
    ].join('\n'),
    // 4 — Helvetica
    '4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>\nendobj',
    // 5 — Helvetica-Bold
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>\nendobj',
    // 6 — Content stream
    `6 0 obj\n<< /Length ${csLen} >>\nstream\n${contentStream}\nendstream\nendobj`,
  ];

  // Cabeçalho PDF (comment com bytes > 127 sinaliza arquivo binário)
  const hdr = '%PDF-1.4\n%\xFF\xFF\xFF\xFF\n';

  // Calcula offsets de cada objeto
  const offsets = [];
  let body = '';
  for (const obj of objs) {
    offsets.push(hdr.length + body.length);
    body += obj + '\n\n';
  }

  // Cross-reference table
  const xrefPos = hdr.length + body.length;
  // Cada entrada xref: exatamente 20 bytes (10 offset + SP + 5 gen + SP + 'n' + SP + LF)
  let xref = `xref\n0 ${objs.length + 1}\n`;
  xref += '0000000000 65535 f \n';
  for (const off of offsets) {
    xref += String(off).padStart(10, '0') + ' 00000 n \n';
  }

  const trailer = [
    'trailer',
    `<< /Size ${objs.length + 1} /Root 1 0 R >>`,
    'startxref',
    String(xrefPos),
    '%%EOF',
  ].join('\n');

  return Buffer.from(hdr + body + xref + trailer, 'latin1');
}

// ─── Laudo de 1 página ────────────────────────────────────────────

/**
 * @param {Object}  args
 * @param {Object}  args.result      — saída de runFullQC
 * @param {Object}  args.metadata    — ffprobe RAW { format, video, audio[] }
 * @param {Object}  args.profile     — perfil QC
 * @param {Object}  [args.obraInfo]  — metadados da obra
 * @returns {Buffer}
 */
export function buildLaudo({ result, metadata, profile, obraInfo = {} }) {
  const { allChecks = [], summary = {}, meta = {} } = result || {};
  const { format = {}, video = {}, audio: audios = [] } = metadata || {};
  const a0 = audios[0] || {};

  const fileName = meta.filePath
    ? basename(meta.filePath)
    : format.filename ? basename(format.filename) : '--';

  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });

  const verdict = summary.verdict || '--';
  const vfg     = VERDICT_FG[verdict] || C.mid;
  const vbg     = VERDICT_BG[verdict] || C.veryLight;

  const dur = fmtDuration(parseFloat(format.duration));
  const fps = fmtFPS(video.r_frame_rate || video.avg_frame_rate);
  const res = (video.width && video.height) ? `${video.width}x${video.height}` : '--';

  // Separa checks: fail/warn são mostrados primeiro; pass/info completam até MAX_ROWS
  const failWarn   = allChecks.filter(c => c?.result === 'fail' || c?.result === 'warn');
  const passeInfos = allChecks.filter(c => c?.result === 'pass'  || c?.result === 'info');
  const MAX_ROWS   = 8;

  let tableChecks = [...failWarn];
  let omitted     = 0;
  if (tableChecks.length < MAX_ROWS) {
    const slots = MAX_ROWS - tableChecks.length;
    tableChecks.push(...passeInfos.slice(0, slots));
    omitted = Math.max(0, passeInfos.length - slots);
  } else if (tableChecks.length > MAX_ROWS) {
    omitted        = tableChecks.length - MAX_ROWS;
    tableChecks    = tableChecks.slice(0, MAX_ROWS);
  }

  // ── Acumula operadores do content stream ────────────────────────
  const ops = [];

  // ── Banda de cabeçalho (y: 800–842) ────────────────────────────
  ops.push(fillRect(0, 800, PW, 42, C.argoBlue));
  ops.push(text(ML,      819, 'ARGO QC', 'F2', 17, C.white));
  ops.push(text(ML,      806, 'Argonautas Design de Video Ltda', 'F1', 7.5, C.hdrText));
  // Título do laudo — lado direito
  ops.push(text(ML + 230, 822, 'LAUDO DE QUALITY CONTROL', 'F2', 10.5, C.white));
  ops.push(text(ML + 230, 808, today, 'F1', 8, C.hdrText));

  // ── Informações do arquivo (y: 773–797) ────────────────────────
  let y = 789;
  // Linha 1
  ops.push(text(ML,       y, 'Arquivo:', 'F2', 8.5, C.mid));
  ops.push(text(ML + 48,  y, trunc(fileName, 55), 'F1', 8.5, C.dark));
  ops.push(text(ML + 330, y, 'Perfil:', 'F2', 8.5, C.mid));
  ops.push(text(ML + 362, y, trunc(profile?.shortName || meta.profileKey || '--', 28), 'F1', 8.5, C.dark));

  y -= 13;
  // Linha 2
  ops.push(text(ML,       y, 'Duração:', 'F2', 8.5, C.mid));
  ops.push(text(ML + 48,  y, dur, 'F1', 8.5, C.dark));
  ops.push(text(ML + 150, y, fps, 'F1', 8.5, C.mid));
  ops.push(text(ML + 330, y, 'Resolução:', 'F2', 8.5, C.mid));
  ops.push(text(ML + 386, y, res, 'F1', 8.5, C.dark));

  y -= 13;
  // Linha 3
  ops.push(text(ML,       y, 'Codec V:', 'F2', 8.5, C.mid));
  ops.push(text(ML + 48,  y, trunc(video.codec_name || '--', 22), 'F1', 8.5, C.dark));
  ops.push(text(ML + 330, y, 'Codec A:', 'F2', 8.5, C.mid));
  const audioDesc = [a0.codec_name, a0.sample_rate ? `${parseInt(a0.sample_rate)/1000}kHz` : '', a0.channels != null ? `${a0.channels}ch` : ''].filter(Boolean).join('  ');
  ops.push(text(ML + 386, y, trunc(audioDesc || '--', 22), 'F1', 8.5, C.dark));

  // Título da obra (se disponível) — linha 4
  if (obraInfo.titulo || obraInfo.diretor) {
    y -= 13;
    if (obraInfo.titulo) {
      ops.push(text(ML,       y, 'Obra:', 'F2', 8.5, C.mid));
      ops.push(text(ML + 48,  y, trunc(obraInfo.titulo, 40), 'F1', 8.5, C.dark));
    }
    if (obraInfo.diretor) {
      ops.push(text(ML + 330, y, 'Dir.:', 'F2', 8.5, C.mid));
      ops.push(text(ML + 362, y, trunc(obraInfo.diretor, 26), 'F1', 8.5, C.dark));
    }
  }

  y -= 7;
  ops.push(hline(ML, y, MR, C.light));
  y -= 4;

  // ── Caixa de veredito (60 pt de altura) ────────────────────────
  const VBOX_H = 54;
  const vboxY  = y - VBOX_H;
  ops.push(fillRect(ML, vboxY, CW, VBOX_H, vbg));
  ops.push(strokeRect(ML, vboxY, CW, VBOX_H, vfg, 0.8));

  // Texto do veredito centrado (aprox — Helvetica-Bold ~0.55× size avg char width)
  const vTxt  = verdict;
  const vSize = 24;
  const vTxtW = vTxt.length * vSize * 0.54;
  const vTxtX = ML + (CW - vTxtW) / 2;
  ops.push(text(vTxtX, vboxY + VBOX_H - 28, vTxt, 'F2', vSize, vfg));

  // Score
  const scoreTxt  = `Score: ${summary.score ?? '--'} / 100`;
  const scoreTxtW = scoreTxt.length * 10 * 0.52;
  const scoreTxtX = ML + (CW - scoreTxtW) / 2;
  ops.push(text(scoreTxtX, vboxY + 10, scoreTxt, 'F1', 10, vfg));

  y = vboxY - 6;
  ops.push(hline(ML, y, MR, C.light));
  y -= 4;

  // ── Linha de contadores ────────────────────────────────────────
  y -= 11;
  const parts = [
    `Total: ${summary.total ?? 0}`,
    `OK: ${summary.passes ?? 0}`,
    `Aviso: ${summary.warns ?? 0}`,
    `Falha: ${summary.fails ?? 0}`,
    summary.crits ? `Critico: ${summary.crits}` : null,
    `Info: ${summary.infos ?? 0}`,
  ].filter(Boolean);

  let cx = ML;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i];
    // Destaque para fail/critico
    const isAlert = p.startsWith('Falha') || p.startsWith('Critico');
    ops.push(text(cx, y, p, isAlert ? 'F2' : 'F1', 8.5, isAlert && (summary.fails > 0 || summary.crits > 0) ? VERDICT_FG.REJEITADO : C.mid));
    cx += p.length * 4.6 + 12;
  }

  y -= 7;
  ops.push(hline(ML, y, MR, C.light));
  y -= 4;

  // ── Bloco técnico expandido (ffprobe) ───────────────────────────
  y -= 10;
  ops.push(text(ML, y, 'Dados tecnicos disponiveis (ffprobe)', 'F2', 8.5, C.argoBlue));
  y -= 11;
  ops.push(fillRect(ML, y - 51, CW, 58, C.rowAlt));
  ops.push(strokeRect(ML, y - 51, CW, 58, C.light, 0.4));

  const tags = { ...(format.tags || {}), ...(video.tags || {}) };
  drawInfoRow(ops, ML + 6,   y,      'Container', firstDefined(format.format_long_name, format.format_name), 34);
  drawInfoRow(ops, ML + 238, y,      'Tamanho',   fmtBytes(format.size), 22);
  drawInfoRow(ops, ML + 374, y,      'Bitrate',   fmtBitrate(format.bit_rate), 22);

  y -= 10;
  drawInfoRow(ops, ML + 6,   y,      'Video',     [video.codec_name, video.profile].filter(Boolean).join(' / ') || '--', 34);
  drawInfoRow(ops, ML + 238, y,      'Pixel fmt', firstDefined(video.pix_fmt), 22);
  drawInfoRow(ops, ML + 374, y,      'Bit depth', firstDefined(video.bits_per_raw_sample, video.bits_per_sample), 22);

  y -= 10;
  drawInfoRow(ops, ML + 6,   y,      'Aspect',    firstDefined(video.display_aspect_ratio, video.sample_aspect_ratio), 34);
  drawInfoRow(ops, ML + 238, y,      'Frames',    firstDefined(video.nb_frames, meta.totalFrames), 22);
  drawInfoRow(ops, ML + 374, y,      'Field',     firstDefined(video.field_order), 22);

  y -= 10;
  drawInfoRow(ops, ML + 6,   y,      'Color',     [video.color_primaries, video.color_transfer, video.color_space].filter(Boolean).join(' / ') || '--', 58);
  drawInfoRow(ops, ML + 374, y,      'Range',     firstDefined(video.color_range), 22);

  y -= 10;
  drawInfoRow(ops, ML + 6,   y,      'Timecode',  tagValue(tags, ['timecode', 'TIMECODE', 'creation_time']), 34);
  drawInfoRow(ops, ML + 238, y,      'Encoder',   tagValue(format.tags, ['encoder', 'ENCODER', 'major_brand']), 48);

  y -= 13;
  ops.push(text(ML, y, 'Audio streams:', 'F2', 7.2, C.mid));
  const audioLines = audios.slice(0, 3);
  if (audioLines.length) {
    for (const [i, a] of audioLines.entries()) {
      drawAudioLine(ops, ML + 62, y - (i * 9), a, i);
    }
    if (audios.length > audioLines.length) {
      ops.push(text(ML + 62, y - (audioLines.length * 9), `... mais ${audios.length - audioLines.length} pistas de audio`, 'F1', 6.8, C.light));
    }
    y -= Math.max(10, audioLines.length * 9);
  } else {
    ops.push(text(ML + 62, y, '--', 'F1', 6.8, C.dark));
    y -= 10;
  }

  y -= 4;
  ops.push(hline(ML, y, MR, C.light));
  y -= 4;

  // ── Tabela de checks ───────────────────────────────────────────
  // Colunas (total = 523 pt): # 20 | Categoria 115 | Check 155 | Res 52 | Detalhe 181
  const COL = { n: ML, cat: ML+20, chk: ML+135, res: ML+290, det: ML+342 };

  y -= 13;

  if (tableChecks.length === 0 && allChecks.length > 0) {
    ops.push(text(ML, y, 'Todos os checks aprovados sem falhas ou avisos.', 'F2', 9, VERDICT_FG.APROVADO));
    y -= 20;
  } else if (allChecks.length === 0) {
    ops.push(text(ML, y, 'Nenhum check disponivel.', 'F1', 9, C.mid));
    y -= 20;
  } else {
    // Cabeçalho da tabela
    ops.push(fillRect(ML, y - 3, CW, 15, C.argoBlue));
    ops.push(text(COL.n,   y, '#',            'F2', 7.5, C.white));
    ops.push(text(COL.cat, y, 'Categoria',    'F2', 7.5, C.white));
    ops.push(text(COL.chk, y, 'Check',        'F2', 7.5, C.white));
    ops.push(text(COL.res, y, 'Resultado',    'F2', 7.5, C.white));
    ops.push(text(COL.det, y, 'Real / Detalhe', 'F2', 7.5, C.white));

    y -= 3;

    for (let i = 0; i < tableChecks.length; i++) {
      const c = tableChecks[i];
      y -= 13;
      if (y < 65) { omitted += tableChecks.length - i; break; }

      // Fundo alternado
      const rowBg = i % 2 === 0 ? C.rowAlt : C.white;
      ops.push(fillRect(ML, y - 3, CW, 13, rowBg));

      const rlabel = (RESULT_LABEL[c.result] || String(c.result).toUpperCase())
        + (c.severity === 'critical' ? ' CRIT' : '');
      const rcolor = RESULT_FG[c.result] || C.dark;

      ops.push(text(COL.n,   y, String(i + 1),           'F1', 7.5, C.mid));
      ops.push(text(COL.cat, y, trunc(c.cat  || '--', 15), 'F1', 7.5, C.dark));
      ops.push(text(COL.chk, y, trunc(c.name || c.id || '--', 20), 'F1', 7.5, C.dark));
      ops.push(text(COL.res, y, rlabel,                   'F2', 7.5, rcolor));
      // Detalhe: prioriza value, depois detail
      const detTxt = c.value ? trunc(c.value, 28) : trunc(c.detail || '--', 28);
      ops.push(text(COL.det, y, detTxt, 'F1', 7.5, C.dark));
    }

    if (omitted > 0) {
      y -= 13;
      ops.push(text(ML, y, `... mais ${omitted} checks omitidos (aprovados / informativos)`, 'F1', 7.5, C.light));
    }
  }

  // ── Banda de rodapé (y: 18–46) ────────────────────────────────
  ops.push(fillRect(0, 18, PW, 28, C.veryLight));
  const foot = `Gerado por ARGO QC v0.2.0  |  Argonautas Design de Video Ltda  |  ${today}`;
  // Centraliza aproximadamente
  const footX = (PW - foot.length * 4.0) / 2;
  ops.push(text(Math.max(ML, footX), 28, foot, 'F1', 7.5, C.mid));

  return assemblePDF(ops.join('\n'));
}
