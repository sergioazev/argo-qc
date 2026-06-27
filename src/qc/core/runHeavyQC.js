// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Heavy QC Orchestrator (Onda U-2-E)
//
//  Orquestra os 10 checks ffmpeg pesados em paralelo via Promise.all.
//  Cada check é independente (pure I/O + função pura) e tolerante a
//  falha (devolve mk('fail', ...)) — nunca lança exception.
//
//  Pattern adotado da skill ffmpeg-qc-commands § 15: 5–6 processos
//  ffmpeg em paralelo consomem CPU mas reduzem 10–15min em série pra
//  2–4min real. Aceitável em app desktop dedicado.
//
//  IMPORTANTE: este orquestrador NÃO inclui validações estruturais
//  (codec, fps, sample rate, resolução, profiles Cinemateca) — essas
//  vêm da Onda U-3 (cinemateca rules + verdict). Aqui é só análise
//  pesada de mídia.
//
//  API:
//      runHeavyQC({ filePath, profile, ffmpegPath?, ffprobePath?,
//                   totalFrames? }) → { checks: [...], summary: {...} }
// ═══════════════════════════════════════════════════════════════════

import { spawn } from "node:child_process";
import { cachedFFProbe } from "./_ffprobeCache.js";
import { spawnFFmpeg }   from "./_spawnFFmpeg.js";

import { runLoudnessCheck }                        from "../checks/loudness.js";
import { evaluateBlack }                           from "../checks/black.js";
import { evaluateFreeze }                          from "../checks/freeze.js";
import { evaluateIdet }                            from "../checks/idet.js";
import { runBRNGCheck }                            from "../checks/signalstats.js";
import { runGOPCheck }                             from "../checks/gop.js";
import { evaluateSilence }                         from "../checks/silence.js";
import { evaluateClipping }                        from "../checks/clipping.js";
import { evaluateStutter }                         from "../checks/stutter.js";
import { evaluateContainer }                       from "../checks/container.js";
import { mk, parseBlack, parseFreeze, parseIdet,
         parseStutter, parseSilence, parseAstats,
         parseContainerErrors }                    from "../parsers/ffmpegParsers.js";

// ─── Passes combinadas (privadas) ───────────────────────────────────

function spawnPass(ffmpegPath, args, useStdout, timeoutMs) {
  return new Promise((resolve) => {
    let out = "";
    const proc = spawn(ffmpegPath, args, {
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

    proc.on("close", () => {
      if (finished) return;
      finished = true; clearTimeout(timer);
      resolve({ out });
    });
  });
}

// Pass A — vídeo completo: blackdetect + freezedetect + erros de container
// OPT-3: container check integrado — elimina 1 spawn ffmpeg separado.
// Os padrões de stderr são disjuntos: blackdetect/freezedetect são marcados por
// [blackdetect @] / [freezedetect @], erros de container por palavras-chave distintas.
function runVideoFullPass({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  if (!filePath) return Promise.resolve([
    mk("black","Análise","Black frames","fail","—","—","filePath não informado"),
    mk("freeze","Análise","Freeze frames","fail","—","—","filePath não informado"),
    mk("container","Container","Integridade","fail","—","—","filePath não informado"),
  ]);
  const args = [
    "-hide_banner", "-i", filePath,
    "-vf", "blackdetect=d=0.05:pix_th=0.10,freezedetect=n=-60dB:d=1.0",
    "-an", "-f", "null", "-",
  ];
  // OPT-2: spawnFFmpeg tenta VideoToolbox; cai para software se não suportado
  return spawnFFmpeg(ffmpegPath, args, false, timeoutMs).then(({ out, timedOut, error }) => {
    if (timedOut) return [
      mk("black","Análise","Black frames","fail","timeout",`${timeoutMs}ms`,"timeout"),
      mk("freeze","Análise","Freeze frames","fail","timeout",`${timeoutMs}ms`,"timeout"),
      mk("container","Container","Integridade","fail","timeout",`${timeoutMs}ms`,"timeout"),
    ];
    if (error) return [
      mk("black","Análise","Black frames","fail","—","—",`Erro: ${error}`),
      mk("freeze","Análise","Freeze frames","fail","—","—",`Erro: ${error}`),
      mk("container","Container","Integridade","fail","—","—",`Erro: ${error}`),
    ];
    return [
      evaluateBlack(parseBlack(out), profile),
      evaluateFreeze(parseFreeze(out)),
      evaluateContainer(parseContainerErrors(out)),
    ];
  });
}

// Pass B — vídeo curto (1500fr): idet + mpdecimate → [idetCheck, stutterCheck]
function runVideoShortPass({ filePath, totalFrames, ffmpegPath = "ffmpeg", timeoutMs = 300000 }) {
  if (!filePath) return Promise.resolve([
    mk("interlace","Análise","Interlacing","fail","—","—","filePath não informado"),
    mk("stutter","Análise","Stutter / duplicados","fail","—","—","filePath não informado"),
  ]);
  const args = [
    "-v", "verbose", "-hide_banner", "-i", filePath,
    "-vf", "idet,mpdecimate=hi=64*12:lo=64*5:frac=0.33",
    "-frames:v", "1500", "-an", "-f", "null", "-",
  ];
  // OPT-2: hwaccel também na pass curta (1500 frames)
  return spawnFFmpeg(ffmpegPath, args, false, timeoutMs).then(({ out, timedOut, error }) => {
    if (timedOut) return [
      mk("interlace","Análise","Interlacing","fail","timeout",`${timeoutMs}ms`,"timeout"),
      mk("stutter","Análise","Stutter / duplicados","fail","timeout",`${timeoutMs}ms`,"timeout"),
    ];
    if (error) return [
      mk("interlace","Análise","Interlacing","fail","—","—",`Erro: ${error}`),
      mk("stutter","Análise","Stutter / duplicados","fail","—","—",`Erro: ${error}`),
    ];
    return [evaluateIdet(parseIdet(out)), evaluateStutter(parseStutter(out), totalFrames)];
  });
}

// Pass C — áudio completo: silencedetect + astats → [silenceCheck, clipCheck]
// silencedetect é passthrough — astats vê os níveis originais
function runAudioFullPass({ filePath, profile, ffmpegPath = "ffmpeg", timeoutMs = 600000 }) {
  if (!filePath) return Promise.resolve([
    mk("silence","Áudio","Silêncio","fail","—","—","filePath não informado"),
    mk("clip","Áudio","Clipping","fail","—","—","filePath não informado"),
  ]);
  const args = [
    "-hide_banner", "-i", filePath,
    "-af", "silencedetect=noise=-50dB:d=0.5,astats=metadata=1:reset=1",
    "-f", "null", "-",
  ];
  return spawnPass(ffmpegPath, args, false, timeoutMs).then(({ out, timedOut, error }) => {
    if (timedOut) return [
      mk("silence","Áudio","Silêncio","fail","timeout",`${timeoutMs}ms`,"timeout"),
      mk("clip","Áudio","Clipping","fail","timeout",`${timeoutMs}ms`,"timeout"),
    ];
    if (error) return [
      mk("silence","Áudio","Silêncio","fail","—","—",`Erro: ${error}`),
      mk("clip","Áudio","Clipping","fail","—","—",`Erro: ${error}`),
    ];
    return [evaluateSilence(parseSilence(out), profile), evaluateClipping(parseAstats(out))];
  });
}

/**
 * Sumariza um array de checks no formato mk(...).
 * Status global: fail > warn > info > pass.
 */
export function aggregateChecks(checks) {
  const arr = Array.isArray(checks) ? checks : [];
  const counts = { pass: 0, warn: 0, fail: 0, info: 0, total: arr.length };
  for (const c of arr) {
    const r = c?.result;
    if (r === "pass" || r === "warn" || r === "fail" || r === "info") counts[r]++;
  }
  const status =
    counts.fail > 0 ? "FAIL" :
    counts.warn > 0 ? "WARNING" :
    counts.info > 0 && counts.pass === 0 ? "INFO" :
                       "PASS";

  return { ...counts, status };
}

/**
 * Tenta descobrir o número total de frames do vídeo via ffprobe.
 * Usa nb_frames primeiro (rápido); se não estiver disponível,
 * cai pra duração × fps. Devolve 0 em caso de falha.
 *
 * Não roda count_frames real (que decodifica o arquivo todo) — caro demais.
 */
// OPT-4: getFrameCount usa cachedFFProbe — evita spawn extra quando
// unifyTechnicalMetadata já chamou ffprobe para o mesmo arquivo.
export async function getFrameCount({ filePath, ffprobePath = "ffprobe" }) {
  if (!filePath) return 0;
  try {
    const raw = await cachedFFProbe(filePath, ffprobePath);
    const streams = raw?.streams || [];
    const v = streams.find(s => s.codec_type === "video");
    if (!v) return 0;

    // 1) nb_frames direto
    const nb = parseInt(v.nb_frames || "", 10);
    if (Number.isFinite(nb) && nb > 0) return nb;

    // 2) duration × fps
    const dur = parseFloat(v.duration || raw?.format?.duration || "0");
    const fr  = v.r_frame_rate || v.avg_frame_rate || "";
    let fps = 0;
    if (fr.includes("/")) {
      const [n, d] = fr.split("/").map(parseFloat);
      if (d > 0) fps = n / d;
    } else {
      fps = parseFloat(fr) || 0;
    }
    if (dur > 0 && fps > 0) return Math.round(dur * fps);
  } catch {
    // qualquer falha de probe → 0
  }
  return 0;
}

/**
 * Executa os 10 checks pesados em paralelo. Tolera falhas individuais —
 * nenhum check joga exception, todos resolvem com mk(...).
 *
 * @param {Object} args
 * @param {string} args.filePath
 * @param {Object} args.profile        perfil de qcProfiles.js
 * @param {string} [args.ffmpegPath]   default "ffmpeg"
 * @param {string} [args.ffprobePath]  default "ffprobe"
 * @param {number} [args.totalFrames]  se omitido, será descoberto via getFrameCount
 * @returns {Promise<{checks: Object[], summary: Object}>}
 */
export async function runHeavyQC({
  filePath,
  profile,
  ffmpegPath = "ffmpeg",
  ffprobePath = "ffprobe",
  totalFrames,
  onProgress,
}) {
  // 1) totalFrames (se não vier, tenta descobrir)
  const frameCount = (totalFrames != null && totalFrames > 0)
    ? totalFrames
    : await getFrameCount({ filePath, ffprobePath });

  // 2) 7 passes em paralelo (era 10) — passes combinadas economizam 3 decodes completos
  const TOTAL = 10;
  let done = 0;
  const tick = (n = 1) => {
    for (let i = 0; i < n; i++) {
      done = Math.min(done + 1, TOTAL);
      onProgress?.({ stage: "heavy", done, total: TOTAL });
    }
  };

  // OPT-3: Pass A agora retorna [black, freeze, container] — 6 branches → 5
  const [
    loudnessCheck,
    [blackCheck, freezeCheck, containerCheck],
    [idetCheck, stutterCheck],
    brngCheck,
    gopCheck,
    [silenceCheck, clipCheck],
  ] = await Promise.all([
    runLoudnessCheck({  filePath, profile, ffmpegPath           }).then(r => { tick();   return r; }),
    runVideoFullPass({  filePath, profile, ffmpegPath           }).then(r => { tick(3);  return r; }),
    runVideoShortPass({ filePath, totalFrames: frameCount, ffmpegPath }).then(r => { tick(2);  return r; }),
    runBRNGCheck({      filePath, profile, ffmpegPath           }).then(r => { tick();   return r; }),
    runGOPCheck({       filePath, profile, ffprobePath          }).then(r => { tick();   return r; }),
    runAudioFullPass({  filePath, profile, ffmpegPath           }).then(r => { tick(2);  return r; }),
  ]);

  // Recompõe array na ordem canônica (mesma dos smokes e da UI)
  const all = [loudnessCheck, blackCheck, freezeCheck, idetCheck, brngCheck,
               gopCheck, silenceCheck, clipCheck, stutterCheck, containerCheck];

  return {
    checks: all,
    summary: aggregateChecks(all),
    meta: {
      filePath,
      profileKey: profile?.shortName || null,
      totalFrames: frameCount,
    }
  };
}
