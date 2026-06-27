// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Check Loudness EBU R128 (Onda U-2-A)
//
//  Mede integrated loudness, true peak e LRA via:
//      ffmpeg -hide_banner -i INPUT -af loudnorm=print_format=summary -f null -
//
//  Saída relevante vai pro stderr (não stdout) — confirmado em
//  skill ffmpeg-qc-commands. loudnorm em modo summary lê arquivo 2 vezes
//  (preciso, R128 oficial). Para arquivo longo aceitar timeout 300s.
//
//  Lógica de avaliação extraída de _archive_qc_app_install/files/main.js
//  linha 590, preservada byte-a-byte:
//
//      inTol = abs(integrated - target) <= tol
//      tpOk  = truePeak == null || truePeak <= true_peak_max
//      res   = inTol && tpOk             ? 'pass'
//            : !inTol && abs(diff) > 6   ? 'fail'
//            : 'warn'
//
//  API:
//      evaluateLoudness(loudnessParsed, profile) → check object (síncrono, puro)
//      runLoudnessCheck({ filePath, profile, ffmpegPath, timeoutMs }) → check (async)
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { mk, parseLoudness } from "../parsers/ffmpegParsers.js";

/**
 * Função pura: dado o objeto parseado de loudness e um profile,
 * devolve o check no formato padrão mk().
 *
 * @param {{integrated:number|null, truePeak:number|null, lra:number|null}} loud
 * @param {Object} profile  perfil com loudness_target, loudness_tol, true_peak_max
 * @returns {Object} check
 */
export function evaluateLoudness(loud, profile) {
  if (!loud || loud.integrated == null) {
    return mk(
      "loudness", "Áudio", "Loudness (EBU R128)",
      "warn", "não medido", "—",
      "Verifique se o arquivo tem áudio"
    );
  }

  const target = profile.loudness_target;
  const tol    = profile.loudness_tol;
  const tpMax  = profile.true_peak_max;

  const diff   = Math.abs(loud.integrated - target);
  const inTol  = diff <= tol;
  const tpOk   = loud.truePeak == null || loud.truePeak <= tpMax;

  const res =
    (inTol && tpOk)        ? "pass" :
    (!inTol && diff > 6)   ? "fail" :
                              "warn";

  const value = `${loud.integrated?.toFixed(1)} LUFS  TP:${loud.truePeak?.toFixed(1)} dBTP  LRA:${loud.lra?.toFixed(1)} LU`;
  const expected = `${target}±${tol} LUFS  TP≤${tpMax} dBTP`;

  const detail = !inTol
    ? `Loudness ${loud.integrated?.toFixed(1)} LUFS → alvo ${target} LUFS`
    : !tpOk
      ? `True Peak ${loud.truePeak?.toFixed(1)} dBTP > limite`
      : "";

  return mk("loudness", "Áudio", "Loudness (EBU R128)", res, value, expected, detail);
}

/**
 * Wrapper async: executa ffmpeg loudnorm + parseia + avalia.
 *
 * @param {Object} args
 * @param {string} args.filePath     caminho absoluto do arquivo
 * @param {Object} args.profile      perfil de QC
 * @param {string} [args.ffmpegPath] caminho do binário (default: "ffmpeg" no PATH)
 * @param {number} [args.timeoutMs]  timeout em ms (default 300000 = 5min)
 * @returns {Promise<Object>} check no formato mk()
 */
export function runLoudnessCheck({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 300000 }) {
  return new Promise((resolve) => {
    if (!filePath) {
      return resolve(mk(
        "loudness", "Áudio", "Loudness (EBU R128)",
        "fail", "—", "—", "filePath não informado"
      ));
    }
    if (!profile || profile.loudness_target == null) {
      return resolve(mk(
        "loudness", "Áudio", "Loudness (EBU R128)",
        "fail", "—", "—", "Profile inválido (sem loudness_target)"
      ));
    }

    const args = [
      "-hide_banner",
      "-i", filePath,
      "-af", "loudnorm=print_format=summary",
      "-f", "null",
      "-"
    ];

    let stderr = "";
    let finished = false;

    const proc = spawn(ffmpegPath, args, { stdio: ["ignore", "ignore", "pipe"] });

    proc.stderr.on("data", (chunk) => { stderr += chunk.toString("utf8"); });

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill("SIGKILL"); } catch {}
      resolve(mk(
        "loudness", "Áudio", "Loudness (EBU R128)",
        "fail", "timeout", `${timeoutMs}ms`, "ffmpeg loudnorm não terminou no tempo limite"
      ));
    }, timeoutMs);

    proc.on("error", (err) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(mk(
        "loudness", "Áudio", "Loudness (EBU R128)",
        "fail", "—", "—", `Erro spawn ffmpeg: ${err.message}`
      ));
    });

    proc.on("close", (code) => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      // ffmpeg pode sair com código 0 (sucesso) ou 1 (já leu tudo mas com warnings)
      // independente disso, o que importa é o stderr
      const loud = parseLoudness(stderr);
      resolve(evaluateLoudness(loud, profile));
    });
  });
}
