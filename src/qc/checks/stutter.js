// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Stutter / Frames Duplicados (Onda U-2-D)
//
//  Conta frames duplicados em amostra de 1500 frames via:
//      ffmpeg -v verbose -hide_banner -i INPUT \
//             -vf "mpdecimate=hi=64*12:lo=64*5:frac=0.33" \
//             -frames:v 1500 -an -f null -
//
//  Cada linha "drop pts:" no stderr = 1 frame duplicado.
//
//  Lógica extraída de main.js linha 583 (legado), preservada byte-a-byte:
//      0 dups  → pass
//      <5      → warn
//      >=5     → fail
//      severity 'critical' se dups > 20
//
//  IMPORTANTE: depende de `totalFrames` do arquivo (vindo de ffprobe
//  na fase de metadata) para calcular percentual. evaluateStutter aceita
//  `dups` e `totalFrames` separados — runStutterCheck precisa receber
//  totalFrames como input (não busca de novo).
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseStutter } from "../parsers/ffmpegParsers.js";

/**
 * @param {number} dups        contagem de "drop pts:" no stderr
 * @param {number} totalFrames total de frames do vídeo (de ffprobe)
 */
export function evaluateStutter(dups, totalFrames) {
  const dupPct = totalFrames > 0
    ? (dups / Math.min(totalFrames, 1500) * 100).toFixed(2)
    : null;

  const result = dups === 0 ? "pass"
              : dups < 5    ? "warn"
                             : "fail";

  const value = dups === 0
    ? "nenhum"
    : `${dups} frames duplicados${dupPct ? ` (${dupPct}%)` : ""}`;

  const expected = "0 duplicados";
  const detail   = dups > 0 ? `${dups} frames duplicados (amostra 1500)` : "";
  const severity = dups > 20 ? "critical" : "normal";

  return mk("stutter", "Análise", "Stutter / duplicados", result, value, expected, detail, severity);
}

export function runStutterCheck({ filePath, totalFrames = 0, ffmpegPath = "ffmpeg", timeoutMs = 300000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("stutter","Análise","Stutter / duplicados","fail","—","—","filePath não informado"));

    const args = [
      "-v", "verbose",
      "-hide_banner",
      "-i", filePath,
      "-vf", "mpdecimate=hi=64*12:lo=64*5:frac=0.33",
      "-frames:v", "1500",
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
      resolve(mk("stutter","Análise","Stutter / duplicados","fail","timeout",`${timeoutMs}ms`,"ffmpeg mpdecimate não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("stutter","Análise","Stutter / duplicados","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateStutter(parseStutter(stderr), totalFrames));
    });
  });
}
