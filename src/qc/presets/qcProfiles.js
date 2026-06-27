// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — QC Profiles (Onda U-1-A)
//
//  Catálogo de presets de QC. Cada preset descreve para um destino
//  (streaming, broadcast, cinema, Cinemateca) os parâmetros aceitos:
//  codecs, fps, sample rate, loudness, true peak, GOP, etc.
//
//  Migrado em 2026-04-30 de:
//    _archive_qc_app_install/files/core/presets.js (CommonJS)
//  para ESM. Conteúdo IDÊNTICO ao legado — não alterar valores aqui
//  sem rodar regression contra fixtures dos parsers.
//
//  Carregado via:
//      import { PROFILES } from "../presets/qcProfiles.js";
//      // ou:
//      import PROFILES from "../presets/qcProfiles.js";
//
//  Adicionar um perfil novo aqui não requer mudanças no main.js — basta
//  o renderer (index.html) ter a key correta no <select id="platform">.
// ═══════════════════════════════════════════════════════════════════

export const PROFILES = {
  streaming: {
    name: 'Streaming (Netflix / Prime / Disney+)', shortName: 'STREAMING',
    video_codecs: ['h264', 'h265', 'hevc', 'vp9', 'av1', 'prores', 'prores_ks'],
    audio_codecs: ['aac', 'ac3', 'eac3', 'truehd', 'flac', 'pcm_s24le', 'pcm_s16le'],
    fps_allowed: [23.976, 24, 25, 29.97, 30, 50, 59.94, 60], fps_tol: 0.02,
    sample_rate: 48000, sample_rate_ok: null, audio_ch_min: 2,
    color_range_req: 'tv', loudness_target: -14, loudness_tol: 2, true_peak_max: -2,
    max_black_dur: 1.0, gop_max_sec: 2, allow_vfr: false, max_silence: 2, brng_max: 2
  },
  broadcast_pal: {
    name: 'Broadcast PAL — Brasil / Europa (25fps)', shortName: 'BROADCAST PAL',
    video_codecs: ['h264', 'mpeg2video', 'xdcam', 'avci', 'avci100', 'prores'],
    audio_codecs: ['pcm_s24le', 'pcm_s16le', 'aac'],
    fps_allowed: [25], fps_tol: 0.001,
    sample_rate: 48000, sample_rate_ok: null, audio_ch_min: 2,
    color_range_req: 'tv', loudness_target: -23, loudness_tol: 1, true_peak_max: -1,
    max_black_dur: 0.5, gop_max_sec: 0.5, allow_vfr: false, max_silence: 1, brng_max: 0
  },
  broadcast_ntsc: {
    name: 'Broadcast NTSC — EUA / Japão (29.97fps)', shortName: 'BROADCAST NTSC',
    video_codecs: ['h264', 'mpeg2video', 'xdcam', 'prores'],
    audio_codecs: ['pcm_s24le', 'pcm_s16le', 'aac'],
    fps_allowed: [29.97, 30], fps_tol: 0.02,
    sample_rate: 48000, sample_rate_ok: null, audio_ch_min: 2,
    color_range_req: 'tv', loudness_target: -23, loudness_tol: 1, true_peak_max: -1,
    max_black_dur: 0.5, gop_max_sec: 0.5, allow_vfr: false, max_silence: 1, brng_max: 0
  },
  youtube: {
    name: 'YouTube / Plataformas Web', shortName: 'YOUTUBE',
    video_codecs: ['h264', 'h265', 'hevc', 'vp9', 'av1'],
    audio_codecs: ['aac', 'opus', 'mp3', 'flac', 'pcm_s16le'],
    fps_allowed: [24, 25, 30, 48, 50, 60], fps_tol: 0.05,
    sample_rate: null, sample_rate_ok: [44100, 48000], audio_ch_min: 2,
    color_range_req: null, loudness_target: -14, loudness_tol: 3, true_peak_max: -1,
    max_black_dur: 2.0, gop_max_sec: 4, allow_vfr: true, max_silence: 3, brng_max: 5
  },
  cinema: {
    name: 'Cinema DCI / Festival / IMF', shortName: 'CINEMA DCI',
    video_codecs: ['jpeg2000', 'prores', 'r10k', 'v410', 'dpx', 'prores_ks'],
    audio_codecs: ['pcm_s24le'],
    fps_allowed: [24, 25, 48], fps_tol: 0.001,
    sample_rate: 48000, sample_rate_ok: null, audio_ch_min: 6,
    color_range_req: null, loudness_target: -20, loudness_tol: 3, true_peak_max: -3,
    max_black_dur: 0, gop_max_sec: 0, allow_vfr: false, max_silence: 1, brng_max: 0
  },

  // ── CINEMATECA BRASILEIRA — Depósito Legal ──────────────────────────────
  // Manual para Depósito Legal de Obras Audiovisuais (2025)
  // Lei do Audiovisual 8.685/1993 + MP 2.228-1/2001

  cinemateca_cinema: {
    name: 'Cinemateca Brasileira — Matriz Cinema (DCI)', shortName: 'CINEMATECA CINEMA',
    // Sequência de imagem: DPX 10-bit log RGB, DPX 16-bit lin RGB, EXR RGB, TIFF 16-bit lin XYZ
    // ffprobe reporta como: dpx, exr, tiff, png
    video_codecs: ['dpx', 'exr', 'tiff', 'png', 'ffv1', 'jpeg2000'],
    // Áudio: .wav sem compressão
    audio_codecs: ['pcm_s24le', 'pcm_s16le', 'pcm_f32le'],
    // 24 fps obrigatório para cinema (seção 3.1)
    fps_allowed: [24], fps_tol: 0.001,
    sample_rate: null, sample_rate_ok: [48000, 96000], audio_ch_min: 6,
    color_range_req: null, loudness_target: -20, loudness_tol: 3, true_peak_max: -3,
    max_black_dur: 0, gop_max_sec: 0, allow_vfr: false, max_silence: 1, brng_max: 0,
    // Campos adicionais específicos Cinemateca
    cinemateca: true,
    tipo: 'cinema',
    // Resoluções DCI aceitas (seção 3.1)
    res_allowed: ['1998×1080', '3996×2160', '2048×858', '4096×1716'],
    res_labels: 'Flat 2K (1998×1080) / Flat 4K (3996×2160) / Scope 2K (2048×858) / Scope 4K (4096×1716)',
    // Áudio WAV obrigatório
    audio_codec_exact: ['pcm_s24le', 'pcm_s16le', 'pcm_f32le'],
    audio_label: 'WAV PCM sem compressão (24 bits, 48kHz ou 96kHz)',
    audio_bits_min: 24,
    // Profundidade de cor mínima (DPX 10-bit ou 16-bit)
    bit_depth_min: 10,
    // Sem compressão — GOP não se aplica a sequências de frames
    gop_intraframe: false,
    // Suportes: LTO-9 ou CRU DX115
    suportes: 'LTO-9 (tar, sem compressão) ou disco CRU DX115 (ext3/ext4/exFAT)',
    // Formatos de arquivo aceitos
    container_req: null, // sequência de frames, não container
    container_label: 'Sequência de imagem: DPX 10-bit log RGB, DPX 16-bit lin RGB, EXR RGB ou TIFF 16-bit lin XYZ'
  },

  cinemateca_tv: {
    name: 'Cinemateca Brasileira — Matriz TV / Outras Telas (MKV/FFV1)', shortName: 'CINEMATECA TV',
    // Cópia combinada: MKV + FFV1 v3 intraframe (seção 3.1)
    video_codecs: ['ffv1'],
    // Áudio FLAC obrigatório (seção 3.1)
    audio_codecs: ['flac'],
    // 23.976 / 29.97 / 59.94 (seção 3.1)
    fps_allowed: [23.976, 29.97, 59.94], fps_tol: 0.01,
    sample_rate: 48000, sample_rate_ok: null, audio_ch_min: 2,
    color_range_req: null, loudness_target: -23, loudness_tol: 3, true_peak_max: -1,
    max_black_dur: 0.5, gop_max_sec: 0, allow_vfr: false, max_silence: 1, brng_max: 0,
    // Campos adicionais específicos Cinemateca
    cinemateca: true,
    tipo: 'tv',
    // Resolução mínima HD (seção 3.1)
    res_allowed: ['1920×1080'],
    res_labels: '1920×1080 (HD) ou superior',
    res_min_w: 1920, res_min_h: 1080,
    // Proporção 1:1.78 (seção 3.1)
    dar_req: '16:9',
    // MKV obrigatório
    container_req: 'matroska',
    container_label: 'Matroska MKV (obrigatório)',
    // FFV1 versão 3 intraframe GOP=1 (seção 3.1)
    codec_v_exact: 'ffv1',
    gop_intraframe: true,
    gop_req: 1,
    // Profundidade mínima 10 bits (seção 3.1)
    bit_depth_min: 10,
    // Áudio FLAC 48kHz 24 bits
    audio_codec_exact: ['flac'],
    audio_label: 'FLAC sem compressão (24 bits, 48kHz)',
    audio_bits_min: 24,
    // Suportes: LTO-9 ou CRU DX115
    suportes: 'LTO-9 (tar, sem compressão) ou disco CRU DX115 (ext3/ext4/exFAT)'
  }
};

// Lista das chaves dos perfis, na ordem em que devem aparecer na UI.
// Útil para popular o <select id="platform"> sem hardcode no renderer.
export const PROFILE_KEYS = Object.keys(PROFILES);

// Retorna um perfil por chave, ou null se não existir.
export function getProfile(key) {
  return PROFILES[key] || null;
}

// Retorna um array de { key, name, shortName, cinemateca, tipo } pronto para popular UI.
// Inclui campos cinemateca e tipo para que o renderer possa marcar perfis especiais (★).
// Deve ser idêntico ao que o IPC handler qc:listProfiles retorna no main.js.
export function listProfiles() {
  return PROFILE_KEYS.map(key => ({
    key,
    name:       PROFILES[key].name,
    shortName:  PROFILES[key].shortName,
    cinemateca: !!PROFILES[key].cinemateca,
    tipo:       PROFILES[key].tipo || null,
  }));
}

export default PROFILES;
