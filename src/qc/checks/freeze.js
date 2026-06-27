// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Freeze Frames (Onda U-2-B)
//
//  Detecta imagens congeladas via:
//      ffmpeg -hide_banner -i INPUT -vf "freezedetect=n=-60dB:d=1.0" -an -f null -
//
//  n=-60dB = threshold de diferença entre frames (mais negativo = mais estático)
//  d=1.0   = mínimo 1 segundo de freeze
//
//  Lógica extraída de main.js linha 559 (legado), preservada byte-a-byte:
//      - 0 freezes → pass
//      - >0 freezes → fail (critical) — qualquer freeze > 1s é grave em entrega pro
//
//  Importante: este check usa fmtDur e tem dependência circular com parsers,
//  então fmtDur é importado do mesmo arquivo de parsers.
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseFreeze, fmtDur } from "../parsers/ffmpegParsers.js";

/**
 * @param {Array<{start:number, dur:number}>} fframes
 * @returns {Object} check
 */
export function evaluateFreeze(fframes) {
  const arr = Array.isArray(fframes) ? fframes : [];
  const result = arr.length === 0 ? "pass" : "fail";
  const value = arr.length === 0
    ? "nenhum"
    : `${arr.length} segmento(s) ${arr.slice(0, 2).map(f => `[${fmtDur(f.start)} ${f.dur.toFixed(1)}s]`).join(" ")}`;
  const expected = "0";
  const detail = arr.length > 0 ? "Imagem congelada detectada" : "";
  const severity = arr.length > 0 ? "critical" : "normal";

  return { ...mk("freeze", "Análise", "Freeze frames", result, value, expected, detail, severity), events: arr };
}

export function runFreezeCheck({ filePath, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("freeze","Análise","Freeze frames","fail","—","—","filePath não informado"));

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-vf", "freezedetect=n=-60dB:d=1.0",
      "-an",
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
      resolve(mk("freeze","Análise","Freeze frames","fail","timeout",`${timeoutMs}ms`,"ffmpeg freezedetect não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("freeze","Análise","Freeze frames","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateFreeze(parseFreeze(stderr)));
    });
  });
}
