// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Clipping de Áudio (Onda U-2-D)
//
//  Mede peak/clip por canal via:
//      ffmpeg -hide_banner -i INPUT -af "astats=metadata=1:reset=1" -f null -
//
//  Em ffmpeg 6.x "Peak count" representa quantos samples chegaram a
//  digital max — indicador direto de clipping.
//
//  Lógica extraída de main.js linha 604 (legado), preservada byte-a-byte
//  (incluindo o quirk `peakMax?.toFixed(2)??(` N/A`)` com espaço inicial
//  no fallback — não é typo, é o comportamento legado intencional).
//
//      totalClip === 0 → pass
//      qualquer clip > 0 → fail (critical)
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseAstats } from "../parsers/ffmpegParsers.js";

/**
 * @param {Array<{ch:number,peak:number|null,rms:number|null,clip:number}>} aChans
 * @returns {Object} check
 */
export function evaluateClipping(aChans) {
  const arr = Array.isArray(aChans) ? aChans : [];
  const totalClip = arr.reduce((s, c) => s + (c.clip || 0), 0);
  const peakMax = arr.length ? Math.max(...arr.map(c => c.peak ?? -Infinity)) : null;

  const result = totalClip === 0 ? "pass" : "fail";

  // Preserva quirks do legado (espaço inicial em ` N/A`, sem ?? no caso fail):
  const value = totalClip === 0
    ? `sem clipping  peak:${peakMax?.toFixed(2) ?? (` N/A`)} dBFS`
    : `${totalClip} peak(s) em ${arr.filter(c => c.clip > 0).length} canal(is)  peak:${peakMax?.toFixed(2)} dBFS`;

  const expected = "0 clippings";
  const detail   = totalClip > 0 ? "Distorção → reprocessar com limiter" : "";
  const severity = totalClip > 0 ? "critical" : "normal";

  return mk("clip", "Áudio", "Clipping", result, value, expected, detail, severity);
}

export function runClippingCheck({ filePath, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("clip","Áudio","Clipping","fail","—","—","filePath não informado"));

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-af", "astats=metadata=1:reset=1",
      "-f", "null",
      "-"
    ];

    let stderr = "";
    let finished = false;
    const proc = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });
    proc.stderr.on("data", c => { stderr += c.toString("utf8"); });

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill("SIGKILL"); } catch {}
      resolve(mk("clip","Áudio","Clipping","fail","timeout",`${timeoutMs}ms`,"ffmpeg astats não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("clip","Áudio","Clipping","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateClipping(parseAstats(stderr)));
    });
  });
}
