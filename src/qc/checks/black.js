// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Black Frames (Onda U-2-B)
//
//  Detecta segmentos pretos via:
//      ffmpeg -hide_banner -i INPUT -vf "blackdetect=d=0.05:pix_th=0.10" -an -f null -
//
//  d=0.05      = mínima duração 50ms (pega flicker de 1 frame em 24fps)
//  pix_th=0.10 = threshold de "preto" (0=preto puro, 0.10=preto com ruído leve)
//
//  Lógica de avaliação extraída de main.js linha 551 (legado), preservada:
//      - 0 segmentos → pass
//      - >0 segmentos com qualquer dur > profile.max_black_dur → fail (critical)
//      - >0 segmentos mas todos abaixo do limite → warn
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseBlack } from "../parsers/ffmpegParsers.js";

/**
 * @param {Array<{start:number,end:number,dur:number}>} bframes
 * @param {Object} profile com max_black_dur
 * @returns {Object} check
 */
export function evaluateBlack(bframes, profile) {
  const arr = Array.isArray(bframes) ? bframes : [];
  const maxDur = profile?.max_black_dur;
  const bfMax  = arr.length ? Math.max(...arr.map(f => f.dur)) : 0;
  const bfCrit = arr.filter(f => f.dur > maxDur);

  const result = arr.length === 0 ? "pass"
              : bfCrit.length > 0 ? "fail"
                                   : "warn";

  const value = arr.length === 0
    ? "nenhum"
    : `${arr.length} segmento(s), máx ${bfMax.toFixed(2)}s`;

  const expected = `máx ${maxDur}s`;
  const detail   = bfCrit.length > 0 ? `${bfCrit.length} segmento(s) acima do limite` : "";
  const severity = bfCrit.length > 0 ? "critical" : "normal";

  const events = arr.map(f => ({ ...f, isCritical: f.dur > maxDur }));
  return { ...mk("black", "Análise", "Black frames", result, value, expected, detail, severity), events };
}

export function runBlackCheck({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("black","Análise","Black frames","fail","—","—","filePath não informado"));
    if (!profile || profile.max_black_dur == null) {
      return resolve(mk("black","Análise","Black frames","fail","—","—","Profile inválido (sem max_black_dur)"));
    }

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-vf", "blackdetect=d=0.05:pix_th=0.10",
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
      resolve(mk("black","Análise","Black frames","fail","timeout",`${timeoutMs}ms`,"ffmpeg blackdetect não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("black","Análise","Black frames","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateBlack(parseBlack(stderr), profile));
    });
  });
}
