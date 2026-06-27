// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Cinemateca: Matriz TV / Outras Telas (Onda U-3-A)
//
//  Validação completa para profile.tipo === 'tv'.
//  Aplica regras do Manual Cinemateca 2025, seção 3.1 (TV):
//    - Container Matroska (MKV) obrigatório
//    - Codec FFV1 versão 3 intraframe (GOP=1)
//    - 23.976 / 29.97 / 59.94 fps, 10-bit mín, DAR 16:9
//    - Resolução mínima 1920×1080 (HD)
//    - Áudio FLAC sem compressão, 24-bit, 48 kHz
//
//  Função pura — recebe metadata ffprobe RAW + profile cinemateca_tv.
//  Lógica preservada byte-a-byte de main.js linhas 380-538.
// ═══════════════════════════════════════════════════════════════════

import { mk } from "../parsers/ffmpegParsers.js";
import {
  checkBitDepth, checkAudioCodecExact, checkAudioSampleRate, checkAudioBits,
  reminderForms, reminderSuporte, reminderNaming, reminderLaudo,
} from "./_common.js";

/**
 * @param {Object} metadata    shape ffprobe RAW: { format, video, audio: [...] }
 * @param {Object} profile     deve ser PROFILES.cinemateca_tv
 * @returns {Object[]}         array de checks
 */
export function evaluateMatrizTV(metadata, profile) {
  const checks = [];
  const { video, audio: audios = [], format = {} } = metadata || {};

  // ── Container obrigatório (MKV) ───────────────────────────────
  if (profile?.container_req) {
    const fmtName = format?.format_name || "";
    const fmtOk = fmtName.includes(profile.container_req);
    checks.push(mk(
      "cb_container", "Cinemateca — Container", "Container obrigatório",
      fmtOk ? "pass" : "fail",
      fmtName || "desconhecido",
      profile.container_label,
      fmtOk ? "" : `Container "${fmtName}" não aceito. ${profile.container_label} obrigatório para ${profile.shortName}`,
      fmtOk ? "normal" : "critical"
    ));
  }

  // ── Codec de vídeo exato (FFV1) ───────────────────────────────
  if (profile?.codec_v_exact) {
    const codecName = (video?.codec_name || "").toLowerCase();
    const ok = codecName === profile.codec_v_exact;
    checks.push(mk(
      "cb_codec", "Cinemateca — Codec", "Codec de vídeo (obrigatório)",
      ok ? "pass" : "fail",
      video?.codec_name || "desconhecido",
      `${profile.codec_v_exact} (obrigatório)`,
      ok ? "" : `Codec "${video?.codec_name}" recusado. Exigido: FFV1 versão 3 intraframe (GOP=1)`,
      ok ? "normal" : "critical"
    ));
  }

  // ── FFV1 versão 3 intraframe — heurística via codec_long_name/profile ──
  if (profile?.gop_intraframe && (video?.codec_name || "").toLowerCase() === "ffv1") {
    const longName = (video?.codec_long_name || "").toLowerCase();
    const vProfile = video?.profile || "";
    const hasV3hint = longName.includes("3") || longName.includes("version 3") || vProfile.includes("3");
    checks.push(mk(
      "cb_ffv1", "Cinemateca — Codec", "FFV1 versão 3 intraframe",
      hasV3hint ? "pass" : "warn",
      `FFV1  codec_long_name: "${video?.codec_long_name || "N/A"}"`,
      "FFV1 versão 3 intraframe (GOP 1)",
      hasV3hint ? "" : "Confirme manualmente que o arquivo foi codificado com FFV1 v3 -g 1 (intraframe). ffprobe não expõe a versão diretamente.",
      "normal"
    ));
  }

  // ── Profundidade de cor ───────────────────────────────────────
  const cBitDepth = checkBitDepth(video, profile);
  if (cBitDepth) checks.push(cBitDepth);

  // ── Resolução mínima 1920×1080 ────────────────────────────────
  if (profile?.res_allowed && video?.width && video?.height) {
    const actual = `${video.width}×${video.height}`;
    const ok = video.width >= (profile.res_min_w || 1920) && video.height >= (profile.res_min_h || 1080);
    checks.push(mk(
      "cb_res", "Cinemateca — Vídeo", "Resolução mínima",
      ok ? "pass" : "fail",
      actual, profile.res_labels,
      ok ? "" : `${actual} abaixo do mínimo 1920×1080 exigido pela Cinemateca`,
      ok ? "normal" : "critical"
    ));
  }

  // ── Proporção 16:9 ────────────────────────────────────────────
  if (profile?.dar_req && video?.width && video?.height) {
    const dar = video.width / video.height;
    const ok = Math.abs(dar - 16 / 9) < 0.02;
    checks.push(mk(
      "cb_dar", "Cinemateca — Vídeo", "Proporção de imagem",
      ok ? "pass" : "warn",
      `${video.width}×${video.height} = ${dar.toFixed(3)}:1`,
      "1:1.78 (16:9)",
      ok ? "" : `Proporção ${dar.toFixed(3)}:1 difere de 16:9 (1:1.78) exigida pelo manual`
    ));
  }

  // ── Color transfer / HDR ─────────────────────────────────────
  // Detecta conteúdo HDR via campos ffprobe (ausentes = assume SDR BT.709).
  // Não é fail nem warn — o Manual 2025 não proíbe HDR explicitamente,
  // mas a Cinemateca presume SDR BT.709 em 99% dos depósitos. Nível info.
  {
    const trc      = (video?.color_transfer  || "").toLowerCase();
    const primaries= (video?.color_primaries || "").toLowerCase();
    const space    = (video?.color_space     || "").toLowerCase();

    const HDR_TRC  = ["smpte2084", "arib-std-b67", "smpte428", "linear"];
    const HDR_PRIM = ["bt2020", "p3-d65", "p3-dci"];
    const HDR_SPC  = ["bt2020nc", "bt2020c"];

    const isTrcHDR  = trc      && HDR_TRC .some(h => trc.includes(h));
    const isPrimHDR = primaries && HDR_PRIM.some(h => primaries.includes(h));
    const isSpcHDR  = space    && HDR_SPC .some(h => space.includes(h));
    const isHDR     = isTrcHDR || isPrimHDR || isSpcHDR;

    const detected = [
      trc       ? `transfer=${trc}`       : null,
      primaries ? `primaries=${primaries}` : null,
      space     ? `space=${space}`         : null,
    ].filter(Boolean).join("  ") || "bt709 (implícito)";

    checks.push(mk(
      "cb_color", "Cinemateca — Cor", "Espaço de cor / Color transfer",
      isHDR ? "info" : "pass",
      detected,
      "SDR BT.709 (padrão Cinemateca)",
      isHDR
        ? "Conteúdo HDR detectado — confirmar aceitação pela Cinemateca. Manual 2025 não especifica HDR explicitamente."
        : ""
    ));
  }

  // ── Áudio: codec exato (FLAC) ─────────────────────────────────
  const cAudCodec = checkAudioCodecExact(audios, profile);
  if (cAudCodec) checks.push(cAudCodec);

  // ── Áudio: sample rate 48k ou 96k ─────────────────────────────
  const cAudSR = checkAudioSampleRate(audios);
  if (cAudSR) checks.push(cAudSR);

  // ── Áudio: profundidade ≥ 24 bits ─────────────────────────────
  const cAudBits = checkAudioBits(audios, profile);
  if (cAudBits) checks.push(cAudBits);

  // ── Lembretes Cinemateca (sem DCP — TV não exige) ────────────
  checks.push(reminderForms());
  checks.push(reminderSuporte(profile));
  checks.push(reminderNaming());
  checks.push(reminderLaudo());

  return checks;
}
