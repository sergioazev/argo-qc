// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Cinemateca: Matriz Cinema (DCI) (Onda U-3-A)
//
//  Validação completa para profile.tipo === 'cinema'.
//  Aplica regras do Manual Cinemateca 2025, seção 3.1 (cinema):
//    - Sequência de imagem (DPX/EXR/TIFF) — não container clássico
//    - Resolução DCI (Flat/Scope 2K/4K)
//    - 24 fps, 10-bit mín, áudio WAV PCM 24-bit, 48k/96k
//
//  Retorna ARRAY de checks no formato mk(...).
//
//  Função pura (sem I/O) — recebe metadata pré-extraída do ffprobe e
//  o profile cinemateca_cinema. Lógica preservada byte-a-byte de
//  main.js linhas 380-538.
// ═══════════════════════════════════════════════════════════════════

import { mk } from "../parsers/ffmpegParsers.js";
import {
  checkBitDepth, checkAudioCodecExact, checkAudioSampleRate, checkAudioBits,
  reminderForms, reminderSuporte, reminderNaming, reminderLaudo, reminderDCP,
} from "./_common.js";

/**
 * @param {Object} metadata    shape ffprobe RAW: { format, video, audio: [...] }
 * @param {Object} profile     deve ser PROFILES.cinemateca_cinema
 * @returns {Object[]}         array de checks
 */
export function evaluateMatrizCinema(metadata, profile) {
  const checks = [];
  const { video, audio: audios = [], format = {} } = metadata || {};

  // ── Tipo de arquivo (sequência) — info ─────────────────────────
  checks.push(mk(
    "cb_container", "Cinemateca — Container", "Tipo de arquivo (sequência)",
    "info",
    format?.format_name || "desconhecido",
    profile?.container_label || "—",
    ""
  ));

  // ── Profundidade de cor ───────────────────────────────────────
  const cBitDepth = checkBitDepth(video, profile);
  if (cBitDepth) checks.push(cBitDepth);

  // ── Resolução DCI (warn se não bate) ──────────────────────────
  if (profile?.res_allowed && video?.width && video?.height) {
    const actual = `${video.width}×${video.height}`;
    const dciRes = ["1998x1080", "3996x2160", "2048x858", "4096x1716"];
    const actualFlat = actual.replace("×", "x");
    const ok = dciRes.includes(actualFlat);
    checks.push(mk(
      "cb_res", "Cinemateca — Vídeo", "Resolução DCI",
      ok ? "pass" : "warn",
      actual, profile.res_labels,
      ok ? "" : `${actual} não é uma das resoluções DCI aceitas. Use pillar box ou letter box para adaptar.`
    ));
  }

  // ── Áudio: codec exato (PCM) ──────────────────────────────────
  const cAudCodec = checkAudioCodecExact(audios, profile);
  if (cAudCodec) checks.push(cAudCodec);

  // ── Áudio: sample rate 48 kHz ou 96 kHz ───────────────────────
  const cAudSR = checkAudioSampleRate(audios);
  if (cAudSR) checks.push(cAudSR);

  // ── Áudio: profundidade ≥ 24 bits ─────────────────────────────
  const cAudBits = checkAudioBits(audios, profile);
  if (cAudBits) checks.push(cAudBits);

  // ── Lembretes Cinemateca ─────────────────────────────────────
  checks.push(reminderForms());
  checks.push(reminderSuporte(profile));
  checks.push(reminderNaming());
  checks.push(reminderDCP()); // só cinema
  checks.push(reminderLaudo());

  return checks;
}
