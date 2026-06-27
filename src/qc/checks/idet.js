// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Interlacing (Onda U-2-B)
//
//  Detecta interlacing via:
//      ffmpeg -hide_banner -i INPUT -vf idet -frames:v 500 -an -f null -
//
//  Analisa amostra de 500 frames (rápido). parseIdet classifica como
//  'progressive', 'interlaced-TFF', 'interlaced-BFF' ou 'unknown'.
//
//  Lógica extraída de main.js linha 565 (legado):
//      - type não começa com 'interlaced' → pass
//      - type começa com 'interlaced'      → warn (deinterlace necessário)
//
//  IMPORTANTE: esse check é warn (não fail) mesmo em interlaced — é opção
//  legítima em alguns deliveries broadcast (1080i59.94, PAL 25i). O perfil
//  pode endurecer isso na Onda U-3 com regra específica por destino.
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseIdet } from "../parsers/ffmpegParsers.js";

/**
 * @param {{type:string, tff:number, bff:number, prog:number}} idet
 * @returns {Object} check
 */
export function evaluateIdet(idet) {
  const i = idet || { type: "unknown", tff: 0, bff: 0, prog: 0 };
  const isInterlaced = typeof i.type === "string" && i.type.startsWith("interlaced");

  const result   = isInterlaced ? "warn" : "pass";
  const value    = i.type === "unknown" ? "N/A" : `${i.type} (prog:${i.prog} tff:${i.tff} bff:${i.bff})`;
  const expected = "progressivo";
  const detail   = isInterlaced ? `${i.type} — deinterlace necessário` : "";

  return mk("interlace", "Análise", "Interlacing", result, value, expected, detail);
}

export function runIdetCheck({ filePath, ffmpegPath = "ffmpeg", timeoutMs = 120000 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("interlace","Análise","Interlacing","fail","—","—","filePath não informado"));

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-vf", "idet",
      "-frames:v", "500",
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
      resolve(mk("interlace","Análise","Interlacing","fail","timeout",`${timeoutMs}ms`,"ffmpeg idet não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("interlace","Análise","Interlacing","fail","—","—",`Erro spawn ffmpeg: ${err.message}`));
    });

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(evaluateIdet(parseIdet(stderr)));
    });
  });
}
