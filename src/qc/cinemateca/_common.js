// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Cinemateca Brasileira: helpers compartilhados (Onda U-3-A)
//
//  Funções puras consumidas tanto por matrizCinema.js quanto matrizTV.js.
//  Toda a lógica preservada byte-a-byte do main.js legado linhas 380-535.
//
//  Forma esperada da metadata de input (shape ffprobe RAW):
//      {
//        format: { format_name, ... },
//        video:  { codec_name, codec_long_name, profile, pix_fmt,
//                  width, height, ... },
//        audio:  [{ codec_name, sample_rate, channels,
//                   bits_per_raw_sample, bits_per_sample, ... }],
//      }
//  Esta shape vem direto do ffprobe (não da unify normalizada).
// ═══════════════════════════════════════════════════════════════════

import { mk } from "../parsers/ffmpegParsers.js";

/**
 * Extrai bit depth do pix_fmt do ffprobe.
 * Lógica preservada de main.js linha 437-439.
 */
export function pixFmtBitDepth(pf) {
  if (!pf) return 0;
  const depthMatch = pf.match(/(\d+)(le|be)?$/);
  if (depthMatch) return parseInt(depthMatch[1]);
  if (pf.includes("8")) return 8;
  if (pf === "yuv420p") return 8;
  return 0;
}

/**
 * Profundidade de cor — Cinemateca (≥ profile.bit_depth_min).
 * main.js linha 433-446.
 */
export function checkBitDepth(video, profile) {
  if (!profile?.bit_depth_min || !video?.pix_fmt) return null;
  const pf = video.pix_fmt;
  const depth = pixFmtBitDepth(pf);
  const ok = depth >= profile.bit_depth_min;
  return mk(
    "cb_depth", "Cinemateca — Cor", "Profundidade de cor",
    ok ? "pass" : "fail",
    `${pf}${depth ? ` (${depth} bits)` : ""}`,
    `≥${profile.bit_depth_min} bits`,
    ok ? "" : `Profundidade ${depth || "?"} bits abaixo do mínimo de ${profile.bit_depth_min} bits exigido`,
    ok ? "normal" : "critical"
  );
}

/**
 * Codec de áudio exato — Cinemateca (PCM para cinema, FLAC para TV).
 * main.js linha 469-477.
 */
export function checkAudioCodecExact(audios, profile) {
  if (!profile?.audio_codec_exact || !audios?.length) return null;
  const a0 = audios[0];
  const ac = (a0.codec_name || "").toLowerCase();
  const ok = profile.audio_codec_exact.includes(ac);
  return mk(
    "cb_acodec", "Cinemateca — Áudio", "Codec de áudio (obrigatório)",
    ok ? "pass" : "fail",
    ac || "desconhecido", profile.audio_label,
    ok ? "" : `Codec "${ac}" não aceito. ${profile.audio_label}`,
    ok ? "normal" : "critical"
  );
}

/**
 * Sample rate — Cinemateca (48 kHz ou 96 kHz).
 * main.js linha 480-488.
 */
export function checkAudioSampleRate(audios) {
  if (!audios?.length) return null;
  const a0 = audios[0];
  const sr = parseInt(a0.sample_rate) || 0;
  const ok = [48000, 96000].includes(sr);
  return mk(
    "cb_sr", "Cinemateca — Áudio", "Sample rate (48kHz ou 96kHz)",
    ok ? "pass" : "fail",
    `${sr} Hz`, "48000 Hz ou 96000 Hz",
    ok ? "" : `${sr} Hz não aceito — Cinemateca exige 48kHz ou 96kHz`,
    ok ? "normal" : "critical"
  );
}

/**
 * Profundidade de áudio (≥ profile.audio_bits_min, default 24).
 * main.js linha 491-498. Retorna null se ffprobe não expôs bits.
 */
export function checkAudioBits(audios, profile) {
  if (!audios?.length) return null;
  const a0 = audios[0];
  const abits = parseInt(a0.bits_per_raw_sample || a0.bits_per_sample || 0);
  if (!abits) return null;
  const min = profile?.audio_bits_min || 24;
  const ok = abits >= min;
  return mk(
    "cb_abits", "Cinemateca — Áudio", "Profundidade de áudio",
    ok ? "pass" : "fail",
    `${abits} bits`, `≥${min} bits`,
    ok ? "" : `${abits} bits abaixo do mínimo de ${min} bits`,
    ok ? "normal" : "critical"
  );
}

// ───── Lembretes informativos (Cinemateca exige independente do arquivo) ─────

/** main.js linha 502-506 */
export function reminderForms() {
  return mk(
    "cb_forms", "Cinemateca — Entrega", "Formulários obrigatórios",
    "info",
    "Ficha Técnica Resumida + Ficha de Cadastro do Depositante",
    "cinemateca.org.br/acervo/depositos-e-doacoes/",
    "Ambas devem ser preenchidas online e enviadas impressas junto ao material físico"
  );
}

/** main.js linha 509-513 */
export function reminderSuporte(profile) {
  return mk(
    "cb_suporte", "Cinemateca — Entrega", "Suporte físico aceito",
    "info",
    profile?.suportes || "—",
    "LTO-9 (tar/sem compressão) ou CRU DX115",
    "Cada suporte deve conter material de apenas um projeto (máx 80% capacidade)"
  );
}

/** main.js linha 516-520 */
export function reminderNaming() {
  return mk(
    "cb_naming", "Cinemateca — Entrega", "Nomenclatura de arquivos",
    "info",
    'Verificar: sem espaços, acentos, maiúsculas; artigos suprimidos; separador "_"',
    "Ex: cabra_marcado_para_morrer / cabra_r02_24_L.wav",
    'Rolos: sufixo "r" + número. Episódios: sufixo "e" + número. Conforme seção 3.5 do manual'
  );
}

/** main.js linha 532-536 */
export function reminderLaudo() {
  return mk(
    "cb_laudo", "Cinemateca — Processo", "Laudo técnico Ancine (a partir de 01/01/2026)",
    "info",
    "Curta: R$1.848,44 / Média: R$2.843,75 / Longa: R$4.375,00 / Série curta-ep: R$1.293,91 / Série média/longa-ep: R$1.990,63",
    "atendimento.depositolegal@cinemateca.org.br",
    "Laudos SAv-MinC / Lei Rouanet: gratuitos. Ancine: custeados pelo projeto a partir de 2026"
  );
}

/** main.js linha 524-528 — só para tipo cinema */
export function reminderDCP() {
  return mk(
    "cb_dcp", "Cinemateca — Entrega", "Cópia DCP obrigatória",
    "info",
    "DCP SMPTE (não Interop), não criptografado, 150–250 Mb/s, áudio 5.1 ou 7.1",
    "DCP SMPTE + DCI — resolução Flat/Scope 2K ou 4K",
    "Deve ser entregue junto da matriz de preservação. DCP Interop não será aceito."
  );
}
