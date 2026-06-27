// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Ficha Generator (Onda U-5-B)
//
//  Gera o DOCX da Ficha Técnica de Depósito Legal da Cinemateca Brasileira.
//  Zero dependências externas — usa apenas docx-writer.js (local) e node:path.
//
//  API:
//      generateFicha({ result, metadata, profile, obraInfo? }) → Buffer
//
//  Entradas:
//      result   — saída de runFullQC: { allChecks, summary, meta }
//      metadata — ffprobe RAW: { format, video, audio[] }
//      profile  — perfil QC de qcProfiles.js
//      obraInfo — campos de identificação da obra (todos opcionais)
//
//  Campos de obraInfo reconhecidos:
//      titulo, tituloOriginal, diretor, anoProducao, tipo, genero,
//      duracao, empresa, cnpj, ancine, lei, observacoes
//
//  Saída: Buffer .docx pronto para gravar (fs.writeFileSync) ou
//         transmitir via IPC Electron.
//
//  Estrutura do documento gerado:
//      Cabeçalho   — ARGO QC + data + arquivo + perfil
//      Seção 1     — Identificação da Obra
//      Seção 2     — Especificações Técnicas
//      Seção 3     — Checklist QC (heavy + cinemateca)
//      Seção 4     — Veredito Final + score + contadores
//      Seção 5     — Lembretes Obrigatórios Cinemateca
//      Rodapé      — assinatura ARGO QC
// ═══════════════════════════════════════════════════════════════════

import { basename }                                             from 'node:path';
import { buildDocx, para, heading, table, emptyPara, pageBreak } from './docx-writer.js';

// ─── Constantes visuais ──────────────────────────────────────────────
const SHADE = {
  pass: 'D5F5E3', // verde
  warn: 'FEF9E7', // amarelo
  fail: 'FDEDEC', // vermelho
  info: 'EBF5FB', // azul
  hdr:  'D6E4F7', // cabeçalho tabela (azul claro)
  warnBg: 'FFF8E1', // fundo aviso
};

const RESULT_LABEL = {
  pass: '✓ PASS',
  warn: '⚠ WARN',
  fail: '✗ FAIL',
  info: 'ℹ INFO',
};

const RESULT_COLOR = {
  pass: '1E8449',
  warn: 'B7770D',
  fail: '922B21',
  info: '1A5276',
};

const VERDICT_COLOR = {
  APROVADO:    '1E8449',
  CONDICIONAL: 'B7770D',
  REJEITADO:   '922B21',
  CANCELADO:   '6E6E6E',
  ERROR:       '6E6E6E',
};

// ─── Helpers internos ────────────────────────────────────────────────

function pixFmtBitDepth(pf) {
  if (!pf) return 0;
  const m = pf.match(/(\d+)(le|be)?$/);
  if (m) return parseInt(m[1]);
  if (pf === 'yuv420p' || pf.includes('8')) return 8;
  return 0;
}

function fmtDuration(secs) {
  if (!secs || isNaN(secs)) return '—';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = Math.floor(secs % 60);
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function fmtFPS(fpsStr) {
  if (!fpsStr) return '—';
  if (typeof fpsStr === 'number') return `${fpsStr} fps`;
  const [num, den] = String(fpsStr).split('/').map(Number);
  if (!den) return `${num} fps`;
  const val = num / den;
  if (Math.abs(val - 23.976) < 0.01) return '23.976 fps (24000/1001)';
  if (Math.abs(val - 29.97)  < 0.01) return '29.97 fps (30000/1001)';
  if (Math.abs(val - 59.94)  < 0.01) return '59.94 fps (60000/1001)';
  const rounded = parseFloat(val.toFixed(3));
  return `${rounded} fps`;
}

// Linha de 2 colunas (2340 + 7020 = 9360 DXA)
function r2(label, value) {
  return [
    { text: label,               bold: true, width: 2340 },
    { text: String(value ?? '—'),            width: 7020 },
  ];
}

// Linha de 2 colunas com cabeçalho (shade nos dois lados)
function hdrRow2(c1, c2) {
  return [
    { text: c1, bold: true, shade: SHADE.hdr, width: 2340 },
    { text: c2, bold: true, shade: SHADE.hdr, width: 7020 },
  ];
}

// Parágrafo tamanho pequeno (10pt = 20 half-points) para células densas
const sp = (txt, opts = {}) => para(
  Array.isArray(txt) ? txt : [{ t: txt, size: 20, ...opts }]
);

// Quebra linhas por '\n' e gera paras de tamanho 20 para células densas
function multilinePara(text) {
  return String(text ?? '—').split('\n').map(line => sp(line));
}

// ─── Gerador principal ───────────────────────────────────────────────

/**
 * @param {Object}  args
 * @param {Object}  args.result      — saída de runFullQC
 * @param {Object}  args.metadata    — ffprobe RAW { format, video, audio[] }
 * @param {Object}  args.profile     — perfil QC (qcProfiles.js)
 * @param {Object}  [args.obraInfo]  — metadados da obra (todos opcionais)
 * @returns {Buffer}
 */
export function generateFicha({ result, metadata, profile, obraInfo = {} }) {
  const parts = [];
  const { allChecks = [], summary = {}, meta = {} } = result || {};
  const { format = {}, video = {}, audio: audios = [] } = metadata || {};
  const a0 = audios[0] || {};

  const fileName = meta.filePath
    ? basename(meta.filePath)
    : format.filename ? basename(format.filename) : '—';

  const today = new Date().toLocaleDateString('pt-BR', {
    day: '2-digit', month: '2-digit', year: 'numeric',
  });

  // ── Cabeçalho ──────────────────────────────────────────────────
  parts.push(heading('ARGO QC — Ficha Técnica para Depósito Legal', 1));
  parts.push(para(
    [{ t: 'Cinemateca Brasileira — Manual para Depósito Legal de Obras Audiovisuais (2025)', italic: true, color: '555555', size: 20 }]
  ));
  parts.push(emptyPara());
  parts.push(table([
    r2('Data do laudo',       today),
    r2('Arquivo analisado',   fileName),
    r2('Perfil QC',           profile?.name || meta.profileKey || '—'),
    r2('Tipo de matriz',
      profile?.tipo === 'cinema' ? 'Matriz Cinema (DCI — sequência de frames)' :
      profile?.tipo === 'tv'     ? 'Matriz TV / Outras Telas (MKV/FFV1)' : '—'),
  ], { colWidths: [2340, 7020] }));
  parts.push(emptyPara());

  // ── 1. Identificação da Obra ────────────────────────────────────
  parts.push(heading('1. Identificação da Obra', 2));
  parts.push(table([
    hdrRow2('Campo', 'Valor'),
    r2('Título',            obraInfo.titulo),
    r2('Título original',   obraInfo.tituloOriginal || obraInfo.titulo),
    r2('Diretor(a)',        obraInfo.diretor),
    r2('Ano de produção',   obraInfo.anoProducao),
    r2('Tipo de obra',      obraInfo.tipo),
    r2('Gênero',            obraInfo.genero),
    r2('Duração total',     obraInfo.duracao || fmtDuration(parseFloat(format.duration))),
    r2('Empresa produtora', obraInfo.empresa),
    r2('CNPJ',              obraInfo.cnpj),
    r2('Registro ANCINE',   obraInfo.ancine),
    r2('Lei de fomento',    obraInfo.lei),
    r2('Observações',       obraInfo.observacoes),
  ], { colWidths: [2340, 7020] }));
  parts.push(emptyPara());

  // ── 2. Especificações Técnicas ──────────────────────────────────
  parts.push(heading('2. Especificações Técnicas', 2));
  const bitDepth = pixFmtBitDepth(video.pix_fmt);
  const fps      = fmtFPS(video.r_frame_rate || video.avg_frame_rate);
  const res      = (video.width && video.height) ? `${video.width}×${video.height}` : '—';
  const dur      = fmtDuration(parseFloat(format.duration));
  const bitrate  = format.bit_rate
    ? `${(parseInt(format.bit_rate) / 1_000_000).toFixed(1)} Mbps`
    : '—';
  const sr    = parseInt(a0.sample_rate) || 0;
  const abits = parseInt(a0.bits_per_raw_sample || a0.bits_per_sample) || 0;

  parts.push(table([
    hdrRow2('Parâmetro', 'Valor'),
    r2('Container',             format.format_long_name || format.format_name || '—'),
    r2('Codec de vídeo',        video.codec_name
      ? `${video.codec_name}${video.codec_long_name ? ` (${video.codec_long_name})` : ''}`
      : '—'),
    r2('Resolução',             res),
    r2('Frame rate',            fps),
    r2('Espaço de cor / pix_fmt', video.pix_fmt
      ? `${video.pix_fmt}${bitDepth ? ` — ${bitDepth} bits` : ''}`
      : '—'),
    r2('Duração',               dur),
    r2('Bitrate total',         bitrate),
    r2('Codec de áudio',        a0.codec_name  || '—'),
    r2('Sample rate',           sr    ? `${sr.toLocaleString('pt-BR')} Hz` : '—'),
    r2('Canais de áudio',       a0.channels != null ? String(a0.channels) : '—'),
    r2('Bits/sample (áudio)',   abits ? `${abits} bits` : '—'),
  ], { colWidths: [2340, 7020] }));
  parts.push(emptyPara());

  // ── 3. Checklist QC ────────────────────────────────────────────
  parts.push(pageBreak());
  parts.push(heading('3. Checklist QC', 2));

  // Larguras: 300 + 1900 + 2100 + 1100 + 3960 = 9360
  const CC = [300, 1900, 2100, 1100, 3960];

  if (allChecks.length === 0) {
    parts.push(para([{ t: 'Nenhum check disponível.', color: '777777' }]));
  } else {
    const checkRows = [[
      { text: '#',                              bold: true, shade: SHADE.hdr, width: CC[0] },
      { text: 'Categoria',                      bold: true, shade: SHADE.hdr, width: CC[1] },
      { text: 'Check',                          bold: true, shade: SHADE.hdr, width: CC[2] },
      { text: 'Resultado',                      bold: true, shade: SHADE.hdr, width: CC[3] },
      { text: 'Real / Esperado / Observação',   bold: true, shade: SHADE.hdr, width: CC[4] },
    ]];

    allChecks.forEach((c, i) => {
      if (!c) return;
      const shade    = SHADE[c.result] || 'FFFFFF';
      const resLabel = (RESULT_LABEL[c.result] || c.result?.toUpperCase() || '—')
        + (c.severity === 'critical' ? ' ⚑' : '');

      const detailParas = [];
      if (c.value)    detailParas.push(sp([{ t: 'Real: ', bold: true, size: 18 }, { t: c.value, size: 18 }]));
      if (c.expected) detailParas.push(sp([{ t: 'Esperado: ', bold: true, size: 18 }, { t: c.expected, size: 18 }]));
      if (c.detail)   detailParas.push(sp([{ t: c.detail, size: 18, color: '666666' }]));
      if (!detailParas.length) detailParas.push(sp('—'));

      checkRows.push([
        { text: String(i + 1),         width: CC[0] },
        { text: c.cat  || '—',         width: CC[1] },
        { text: c.name || c.id || '—', width: CC[2] },
        {
          paras: [sp([{
            t: resLabel,
            bold:  c.severity === 'critical',
            size:  18,
            color: RESULT_COLOR[c.result] || '333333',
          }])],
          shade,
          width: CC[3],
        },
        {
          paras: detailParas,
          shade: c.result !== 'pass' ? shade : undefined,
          width: CC[4],
        },
      ]);
    });

    parts.push(table(checkRows, { colWidths: CC }));
  }
  parts.push(emptyPara());

  // ── 4. Veredito Final ───────────────────────────────────────────
  parts.push(pageBreak());
  parts.push(heading('4. Veredito Final', 2));

  const v      = summary.verdict || '—';
  const vColor = VERDICT_COLOR[v] || '333333';
  parts.push(para(
    [{ t: v, bold: true, size: 52, color: vColor, font: 'Calibri' }],
    { align: 'center' }
  ));
  parts.push(emptyPara());

  parts.push(table([
    hdrRow2('Indicador', 'Valor'),
    r2('Score',               `${summary.score ?? '—'} / 100`),
    r2('Total de checks',     String(summary.total   ?? 0)),
    r2('✓ Aprovados (pass)',  String(summary.passes  ?? 0)),
    r2('⚠ Avisos (warn)',     String(summary.warns   ?? 0)),
    r2('✗ Falhas (fail)',     String(summary.fails   ?? 0)),
    r2('⚑ Falhas críticas',  String(summary.crits   ?? 0)),
    r2('ℹ Info / Lembretes',  String(summary.infos   ?? 0)),
  ], { colWidths: [2340, 7020] }));
  parts.push(emptyPara());

  // ── 5. Lembretes Obrigatórios ──────────────────────────────────
  parts.push(heading('5. Lembretes Obrigatórios — Cinemateca Brasileira', 2));

  // Larguras: 2000 + 3680 + 3680 = 9360
  const LC = [2000, 3680, 3680];

  const lembretesList = [
    [
      'Formulários',
      'Ficha Técnica Resumida + Ficha de Cadastro do Depositante\ncineteca.org.br/acervo/depositos-e-doacoes/',
      'Ambas preenchidas online e enviadas impressas junto ao material físico',
    ],
    [
      'Suporte físico',
      profile?.suportes || 'LTO-9 (tar/sem compressão) ou disco CRU DX115 (ext3/ext4/exFAT)',
      'Cada suporte deve conter material de apenas um projeto (máx 80% capacidade)',
    ],
    [
      'Nomenclatura',
      'Sem espaços, acentos, maiúsculas; artigos suprimidos; separador "_"',
      'Ex: cabra_marcado_para_morrer — Rolos: sufixo "r"; Ep.: sufixo "e"\nSeção 3.5 do manual',
    ],
  ];

  if (profile?.tipo === 'cinema') {
    lembretesList.push([
      'Cópia DCP obrigatória',
      'DCP SMPTE (não Interop), não criptografado\n150–250 Mb/s, áudio 5.1 ou 7.1',
      'Entregar junto da matriz de preservação. DCP Interop NÃO será aceito.',
    ]);
  }

  lembretesList.push([
    'Laudo técnico Ancine\n(a partir de 01/01/2026)',
    'Curta: R$1.848,44 / Média: R$2.843,75 / Longa: R$4.375,00\nSérie curta-ep: R$1.293,91 / Série média/longa-ep: R$1.990,63',
    'SAv-MinC / Lei Rouanet: gratuitos. Ancine: custeados pelo projeto.\natendimento.depositolegal@cinemateca.org.br',
  ]);

  const lembretesRows = [[
    { text: 'Item',       bold: true, shade: SHADE.hdr, width: LC[0] },
    { text: 'Descrição',  bold: true, shade: SHADE.hdr, width: LC[1] },
    { text: 'Observação', bold: true, shade: SHADE.hdr, width: LC[2] },
  ]];

  for (const [item, desc, obs] of lembretesList) {
    lembretesRows.push([
      { paras: multilinePara(item), shade: SHADE.warnBg, width: LC[0] },
      { paras: multilinePara(desc),                      width: LC[1] },
      { paras: multilinePara(obs),                       width: LC[2] },
    ]);
  }

  parts.push(table(lembretesRows, { colWidths: LC }));
  parts.push(emptyPara());

  // ── Rodapé ─────────────────────────────────────────────────────
  parts.push(para(
    [{ t: `Gerado por ARGO QC v0.2.0 — Argonautas Design de Video Ltda — ${today}`, color: 'AAAAAA', size: 18 }],
    { align: 'center' }
  ));

  return buildDocx(parts);
}
