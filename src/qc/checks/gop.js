// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check GOP / Keyframes (Onda U-2-C)
//
//  Mede intervalo médio/máximo entre I-frames via:
//      ffprobe -v quiet -select_streams v:0 -show_frames \
//              -show_entries frame=key_frame,best_effort_timestamp_time,pict_type \
//              -of csv=print_section=0 INPUT
//
//  No legado havia "| head -600" no shell para amostrar. Aqui truncamos
//  no JS após 600 linhas (preserva regression contra legado).
//
//  Lógica extraída de main.js linha 574 (legado), preservada:
//      Se gop.avg != null E p.gop_max_sec > 0:
//          ok = gop.max <= gop_max_sec * 1.2   (margem 20%)
//          result = ok ? 'pass' : 'fail'
//      Senão result = 'info' (cinema/cinemateca aceitam I-frame only ou
//      sem amostra suficiente)
//
//  Profiles I-frame only (cinema, cinemateca_*) têm gop_max_sec=0 → info.
//  GOP=1 (FFV1 intraframe) é validado em outro check (codec_v_exact).
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseGOP } from "../parsers/ffmpegParsers.js";

/**
 * @param {{avg:number|null,max:number|null,min:number|null,count:number}} gop
 * @param {Object} profile com gop_max_sec
 * @returns {Object} check
 */
export function evaluateGOP(gop, profile) {
  const g = gop || { avg: null, max: null, min: null, count: 0 };
  const maxSec = profile?.gop_max_sec ?? 0;

  let result = "info";
  let detail = "";
  if (g.avg != null && maxSec > 0) {
    const ok = g.max <= maxSec * 1.2;
    result = ok ? "pass" : "fail";
    detail = ok ? "" : `GOP máx ${g.max.toFixed(2)}s > limite ${maxSec}s`;
  }

  const value = g.count < 2
    ? "N/A (poucos keyframes)"
    : `avg:${g.avg?.toFixed(3)}s max:${g.max?.toFixed(3)}s (${g.count} I-frames)`;

  const expected = maxSec > 0 ? `≤${maxSec}s` : "I-frame only";

  return mk("gop", "Análise", "GOP / Keyframes", result, value, expected, detail);
}

/**
 * Trunca um buffer em N linhas (replica `| head -N` do shell).
 * Preserva o terminador final de linha como o head faz.
 */
function truncateToLines(s, n) {
  const lines = s.split("\n");
  if (lines.length <= n) return s;
  return lines.slice(0, n).join("\n");
}

export function runGOPCheck({ filePath, profile, ffprobePath = "ffprobe", timeoutMs = 180000, maxLines = 600 }) {
  return new Promise((resolve) => {
    if (!filePath) return resolve(mk("gop","Análise","GOP / Keyframes","fail","—","—","filePath não informado"));
    if (!profile) return resolve(mk("gop","Análise","GOP / Keyframes","fail","—","—","Profile inválido"));

    const args = [
      "-v", "quiet",
      "-select_streams", "v:0",
      "-show_frames",
      "-show_entries", "frame=key_frame,best_effort_timestamp_time,pict_type",
      "-of", "csv=print_section=0",
      filePath
    ];

    let stdout = "";
    let finished = false;
    let killedEarly = false;

    const proc = spawn(ffprobePath, args, { stdio: ["ignore", "pipe", "ignore"] });

    const finalize = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      const truncated = truncateToLines(stdout, maxLines);
      resolve(evaluateGOP(parseGOP(truncated), profile));
    };

    proc.stdout.on("data", c => {
      if (finished) return;
      stdout += c.toString("utf8");
      // matar cedo quando atingir o suficiente, replicando | head -N
      if (!killedEarly) {
        const linesSoFar = (stdout.match(/\n/g) || []).length;
        if (linesSoFar >= maxLines) {
          killedEarly = true;
          try { proc.kill("SIGTERM"); } catch {}
        }
      }
    });

    const timer = setTimeout(() => {
      if (finished) return;
      try { proc.kill("SIGKILL"); } catch {}
      finished = true;
      resolve(mk("gop","Análise","GOP / Keyframes","fail","timeout",`${timeoutMs}ms`,"ffprobe não terminou no tempo limite"));
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve(mk("gop","Análise","GOP / Keyframes","fail","—","—",`Erro spawn ffprobe: ${err.message}`));
    });

    proc.on("close", finalize);
  });
}

// exportar truncate para teste (smoke usa)
export { truncateToLines };
