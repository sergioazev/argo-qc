// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Silêncio (Onda U-2-D)
//
//  Detecta silêncios prolongados via:
//      ffmpeg -hide_banner -i INPUT -af "silencedetect=noise=-50dB:d=0.5" -f null -
//
//  noise=-50dB = abaixo disso é considerado silêncio
//  d=0.5       = mínimo 500ms para reportar
//
//  Lógica extraída de main.js linha 597 (legado), preservada byte-a-byte:
//      0 segs → pass
//      qualquer seg.dur > p.max_silence → fail (critical)
//      todos abaixo do limite → warn
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseSilence } from "../parsers/ffmpegParsers.js";

/**
 * @param {Array<{start:number,dur:number}>} silSegs
 * @param {Object} profile com max_silence
 */
export function evaluateSilence(silSegs, profile) {
  const arr = Array.isArray(silSegs) ? silSegs : [];
  const limit = profile?.max_silence;
  const silMax  = arr.length ? Math.max(...arr.map(s => s.dur)) : 0;
  const silCrit = arr.filter(s => s.dur > limit);

  const result = arr.length === 0 ? "pass"
              : silCrit.length > 0 ? "fail"
                                    : "warn";

  const value = arr.length === 0
    ? "nenhum"
    : `${arr.length} seg., máx ${silMax.toFixed(2)}s${silCrit.length > 0 ? ` [${silCrit.length} crítico(s)]` : ""}`;

  const expected = `máx ${limit}s`;
  const detail   = silCrit.length > 0 ? `${silCrit.length} segmento(s) > ${limit}s` : "";
  const severity = silCrit.length > 0 ? "critical" : "normal";

  const events = arr.map(s => ({ ...s, isCritical: s.dur > limit }));
  return { ...mk("silence", "Áudio", "Silêncio", result, value, expected, detail, severity), events };
}

export function runSilenceCheck({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("silence","Áudio","Silêncio","fail","—","—","filePath não informado"));
    if (!profile || profile.max_silence == null) {
      return resolve(mk("silence","Áudio","Silêncio","fail","—","—","Profile inválido (sem max_silence)"));
    }

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-af", "silencedetect=noise=-50dB:d=0.5",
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
      resolve(mk("silence","Áudio","Silêncio","fail","timeout",`${timeoutMs}ms`,"ffmpeg silencedetect não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("silence","Áudio","Silêncio","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateSilence(parseSilence(stderr), profile));
    });
  });
}
