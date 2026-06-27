// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Full QC Pipeline (Onda U-4-A)
//
//  Pipeline completo formal — promove a função inline do smoke-verdict.js
//  para módulo reutilizável (Electron main usa via IPC, smoke usa direto).
//
//  Encadeia:
//    1) runHeavyQC(filePath, profile)                → 10 heavy checks
//    2) profile.cinemateca? evaluateMatriz{Cinema|TV} → 11–13 cinemateca checks
//    3) buildSummary([...heavy, ...cinemateca])       → veredito + score
//
//  Cancelamento:
//    Aceita opcionalmente um AbortSignal externo. Quando abortado,
//    encerra graciosamente — os procs ffmpeg filhos continuam até
//    seus próprios timeouts ou ate ffmpeg terminar normalmente, e o
//    resultado é descartado. É a abordagem segura: cancelamento "duro"
//    de procs já disparados fica para iteração futura se necessário.
//
//  API:
//      runFullQC({ filePath, profile, ffmpegPath?, ffprobePath?,
//                  totalFrames?, signal? })
//        → { heavyChecks, cinematecaChecks, allChecks, summary, meta }
//
//      Em caso de abort, summary inclui `verdict: "CANCELADO"` e
//      flag `canceled: true` na meta.
// ═══════════════════════════════════════════════════════════════════

import { runHeavyQC }                 from "./runHeavyQC.js";
import { evaluateMatrizCinema }       from "../cinemateca/matrizCinema.js";
import { evaluateMatrizTV }           from "../cinemateca/matrizTV.js";
import { buildSummary }               from "../verdict/computeVerdict.js";
import { cachedFFProbe }              from "./_ffprobeCache.js";

/**
 * Adapta JSON cru do ffprobe → shape esperada pelas matrizes Cinemateca:
 *   { format, video (1° stream video), audio (lista streams audio) }
 */
export function rawMetadataFromFFProbe(json) {
  const streams = json?.streams || [];
  return {
    format: json?.format || {},
    video:  streams.find(s => s.codec_type === "video") || null,
    audio:  streams.filter(s => s.codec_type === "audio"),
  };
}

/**
 * Sentinela de cancelamento — resolve graciosamente sem joga exception.
 */
function buildCanceledResult({ filePath, profile, totalFrames, reason }) {
  return {
    heavyChecks: [],
    cinematecaChecks: [],
    allChecks: [],
    summary: {
      verdict: "CANCELADO",
      score: 0, total: 0, fails: 0, crits: 0, warns: 0, passes: 0, infos: 0,
    },
    meta: {
      filePath,
      profileKey: profile?.shortName || null,
      totalFrames: totalFrames || 0,
      canceled: true,
      reason: reason || "AbortSignal received",
    }
  };
}

/**
 * Pipeline completo. Async. Tolerante a falhas individuais e cancelamento.
 *
 * @param {Object} args
 * @param {string} args.filePath
 * @param {Object} args.profile
 * @param {string} [args.ffmpegPath]
 * @param {string} [args.ffprobePath]
 * @param {number} [args.totalFrames]
 * @param {AbortSignal} [args.signal]
 * @returns {Promise<Object>}
 */
export async function runFullQC({
  filePath,
  profile,
  ffmpegPath = "ffmpeg",
  ffprobePath = "ffprobe",
  totalFrames,
  signal,
  onProgress,
}) {
  // Se já abortado antes de começar, sai logo
  if (signal?.aborted) {
    return buildCanceledResult({ filePath, profile, totalFrames, reason: "aborted before start" });
  }

  onProgress?.({ stage: "start", done: 0, total: 10 });

  // 1) Heavy checks — Promise.all dos 10 checks
  const heavy = await runHeavyQC({ filePath, profile, ffmpegPath, ffprobePath, totalFrames, onProgress });
  if (signal?.aborted) {
    return buildCanceledResult({ filePath, profile, totalFrames: heavy.meta?.totalFrames, reason: "aborted after heavy" });
  }

  // 2) Cinemateca (se aplicável)
  let cinematecaChecks = [];
  if (profile?.cinemateca) {
    onProgress?.({ stage: "cinemateca", done: 10, total: 10 });
    try {
      const raw = await cachedFFProbe(filePath, ffprobePath); // OPT-4: reutiliza probe já feita em runHeavyQC
      if (signal?.aborted) {
        return buildCanceledResult({ filePath, profile, totalFrames: heavy.meta?.totalFrames, reason: "aborted during cinemateca probe" });
      }
      const meta = rawMetadataFromFFProbe(raw);
      cinematecaChecks = profile.tipo === "cinema"
        ? evaluateMatrizCinema(meta, profile)
        : evaluateMatrizTV(meta, profile);
    } catch (err) {
      // Falha na probe Cinemateca não invalida o heavy — retorna sem o módulo
      cinematecaChecks = [];
    }
  }

  onProgress?.({ stage: "verdict", done: 10, total: 10 });

  // 3) Veredito final
  const allChecks = [...heavy.checks, ...cinematecaChecks];
  const summary = buildSummary(allChecks);

  return {
    heavyChecks: heavy.checks,
    cinematecaChecks,
    allChecks,
    summary,
    meta: {
      ...heavy.meta,
      profileKey: profile?.shortName || null,
      cinematecaApplied: profile?.cinemateca === true,
      cinematecaCount: cinematecaChecks.length,
      heavyCount: heavy.checks.length,
      totalCount: allChecks.length,
    }
  };
}
