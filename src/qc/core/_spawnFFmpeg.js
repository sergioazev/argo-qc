// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Wrapper de spawn ffmpeg com VideoToolbox (OPT-2)
//
//  No macOS + Apple Silicon, o media engine de hardware (VideoToolbox)
//  acelera decode de H.264, HEVC e ProRes em 3–5×.
//
//  Estratégia:
//    1) Tenta com -hwaccel videotoolbox (hardware)
//    2) Se falhar (codec incompatível, sinal de erro "videotoolbox"
//       no stderr, ou saída vazia), reexecuta sem hwaccel (software)
//    3) Em plataformas não-macOS: pula direto para software
//
//  Os callers continuam usando a mesma API que spawnPass() em runHeavyQC.
//  Esta função é drop-in para substituir spawnPass quando hwaccel for útil.
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";

const IS_MAC = process.platform === "darwin";

/**
 * Executa ffmpeg com os args fornecidos, capturando stdout ou stderr.
 * Retorna { out, timedOut?, error? } igual a spawnPass().
 *
 * @param {string}   ffmpegPath
 * @param {string[]} args         args SEM o binário ffmpeg
 * @param {boolean}  useStdout    true → captura stdout; false → stderr
 * @param {number}   timeoutMs
 * @param {boolean}  [hwaccel]    true → insere -hwaccel videotoolbox antes de -i
 */
function _spawn(ffmpegPath, args, useStdout, timeoutMs, hwaccel) {
  return new Promise((resolve) => {
    const finalArgs = (hwaccel && IS_MAC)
      ? insertHWAccel(args)
      : args;

    let out = "";
    const proc = spawn(ffmpegPath, finalArgs, {
      stdio: ["ignore", useStdout ? "pipe" : "ignore", useStdout ? "ignore" : "pipe"],
    });
    const stream = useStdout ? proc.stdout : proc.stderr;
    stream.on("data", c => { out += c.toString("utf8"); });

    let finished = false;
    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill("SIGKILL"); } catch {}
      resolve({ out, timedOut: true });
    }, timeoutMs);

    proc.on("error", err => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve({ out, error: err.message });
    });

    proc.on("close", code => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve({ out, code });
    });
  });
}

/** Insere -hwaccel videotoolbox imediatamente antes de -i */
function insertHWAccel(args) {
  const iIdx = args.indexOf("-i");
  if (iIdx < 0) return args; // defensivo
  return [
    ...args.slice(0, iIdx),
    "-hwaccel", "videotoolbox",
    ...args.slice(iIdx),
  ];
}

/** Retorna true se o resultado indica falha do VideoToolbox */
function hwaccelFailed({ out, error, code }) {
  if (error) return true;
  if (out.includes("videotoolbox") && (
    out.includes("Error") || out.includes("Failed") || out.includes("not supported")
  )) return true;
  // Saída completamente vazia com código não-zero pode indicar falha de hwaccel
  if (code !== 0 && code != null && out.trim().length === 0) return true;
  return false;
}

/**
 * Drop-in replacement para spawnPass() com tentativa VideoToolbox + fallback.
 * Em plataformas não-macOS comporta-se exatamente como spawnPass().
 *
 * @param {string}   ffmpegPath
 * @param {string[]} args
 * @param {boolean}  useStdout
 * @param {number}   timeoutMs
 */
export async function spawnFFmpeg(ffmpegPath, args, useStdout, timeoutMs) {
  if (!IS_MAC) {
    // Não-macOS: sem VideoToolbox, usa spawn direto
    return _spawn(ffmpegPath, args, useStdout, timeoutMs, false);
  }

  // Tentativa 1: VideoToolbox
  const hwResult = await _spawn(ffmpegPath, args, useStdout, timeoutMs, true);

  if (!hwaccelFailed(hwResult)) return hwResult;

  // Fallback: software decode
  return _spawn(ffmpegPath, args, useStdout, timeoutMs, false);
}
