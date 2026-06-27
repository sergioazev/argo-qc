// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Broadcast Range (BRNG / signalstats) (Onda U-2-C)
//
//  Mede % de pixels fora do intervalo broadcast legal (Y 16–235 em 8-bit
//  ou equivalente) via:
//      ffmpeg -hide_banner -i INPUT -frames:v 200 \
//             -vf "signalstats=stat=brng,metadata=print:file=-" \
//             -an -f null -
//
//  IMPORTANTE: a saída do filtro "metadata=print:file=-" vai pra STDOUT
//  (não stderr como nos outros filtros). 200 frames = amostra rápida.
//
//  Lógica extraída de main.js linha 612 (legado), preservada byte-a-byte:
//      ok    = avg <= (brng_max||0) + 0.001
//      res   = ok ? 'pass' : avg < 1 ? 'warn' : 'fail'
//      brng==null → info "N/A"
//
//  Tolerância: BRNG é amostragem — perfil cinema (full range, brng_max=0)
//  espera 0%, broadcast também 0%, streaming aceita 2%.
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseBRNG } from "../parsers/ffmpegParsers.js";

/**
 * @param {{avg:number,max:number,frames:number}|null} brng
 * @param {Object} profile com brng_max
 * @returns {Object} check
 */
export function evaluateBRNG(brng, profile) {
  if (brng == null) {
    return mk("brng", "Análise", "Broadcast range", "info", "N/A", "—", "");
  }
  const limit = profile?.brng_max != null ? profile.brng_max : 0;
  const ok = brng.avg <= limit + 0.001;
  const result = ok ? "pass" : (brng.avg < 1 ? "warn" : "fail");

  const value = `avg:${brng.avg.toFixed(3)}%  max:${brng.max.toFixed(3)}%  (${brng.frames} frames)`;
  const expected = `≤${limit}%`;
  const detail = brng.avg > limit ? `${brng.avg.toFixed(3)}% pixels ilegais` : "";

  return mk("brng", "Análise", "Broadcast range (BRNG)", result, value, expected, detail);
}

export function runBRNGCheck({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 180000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("brng","Análise","Broadcast range","fail","—","—","filePath não informado"));
    if (!profile) return resolve(mk("brng","Análise","Broadcast range","fail","—","—","Profile inválido"));

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-frames:v", "200",
      "-vf", "signalstats=stat=brng,metadata=print:file=-",
      "-an",
      "-f", "null",
      "-"
    ];

    let stdout = "";
    let finished = false;
    const proc = spawn(ffmpegPath, args, { stdio: ["ignore", "pipe", "ignore"] });
    proc.stdout.on("data", c => { stdout += c.toString("utf8"); });

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill("SIGKILL"); } catch {}
      resolve(mk("brng","Análise","Broadcast range","fail","timeout",`${timeoutMs}ms`,"ffmpeg signalstats não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("brng","Análise","Broadcast range","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateBRNG(parseBRNG(stdout), profile));
    });
  });
}
