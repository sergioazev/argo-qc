// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Container Integrity (Onda U-2-D)
//
//  Roda o decoder em modo silent reportando só erros via:
//      ffmpeg -v error -i INPUT -f null -
//
//  Lê o arquivo inteiro. Cada linha do stderr é um erro real.
//  parseContainerErrors filtra para erros relevantes
//  (non-monoton, DTS out of order, invalid, corrupt, error while decoding,
//  missing picture).
//
//  Lógica extraída de main.js linha 545 (legado), preservada byte-a-byte:
//      0 erros            → pass
//      monoton.length>0   → fail (critical, dessincronia A/V garantida)
//      outros erros       → warn
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseContainerErrors } from "../parsers/ffmpegParsers.js";

/**
 * @param {string[]} ciErrors  array de linhas de erro (output de parseContainerErrors)
 */
export function evaluateContainer(ciErrors) {
  const arr = Array.isArray(ciErrors) ? ciErrors : [];
  const monoton = arr.filter(l => /non.monoton|out.of.order/i.test(l));
  const others  = arr.length - monoton.length;

  const result = arr.length === 0 ? "pass"
              : monoton.length > 0 ? "fail"
                                    : "warn";

  const value = arr.length === 0
    ? "0 erros"
    : `${arr.length} erro(s): ${monoton.length} timestamp, ${others} outro`;

  const expected = "0 erros";
  const detail   = monoton.length > 0 ? "Timestamps não-monótonos — dessincronismo garantido" : "";
  const severity = monoton.length > 0 ? "critical" : "normal";

  return mk("container", "Container", "Integridade", result, value, expected, detail, severity);
}

export function runContainerCheck({ filePath, ffmpegPath = "ffmpeg", timeoutMs = 120000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("container","Container","Integridade","fail","—","—","filePath não informado"));

    const args = [
      "-v", "error",
      "-i", filePath,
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
      resolve(mk("container","Container","Integridade","fail","timeout",`${timeoutMs}ms`,"ffmpeg container check não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("container","Container","Integridade","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateContainer(parseContainerErrors(stderr)));
    });
  });
}
