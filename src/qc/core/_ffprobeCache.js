// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Cache ffprobe por sessão (OPT-4)
//
//  ffprobe é chamado 3× por análise completa:
//    1) getFrameCount() em runHeavyQC
//    2) runFFProbe() em unifyTechnicalMetadata
//    3) runFFProbe() em runFullQC (perfis Cinemateca)
//
//  Este módulo devolve a mesma Promise para o mesmo filePath
//  dentro de uma janela de 60s. Zero I/O extra para o mesmo arquivo.
//
//  TTL de 60s: suficiente para cobrir uma análise completa
//  (típico: 30–120s), descarta automaticamente depois.
// ═══════════════════════════════════════════════════════════════════

import { runFFProbe } from "../probes/ffprobe.js";

const _cache = new Map(); // filePath → { promise, timer }

/**
 * Retorna a Promise do ffprobe para filePath.
 * Se já existir uma Promise em cache (dentro do TTL), reutiliza.
 *
 * @param {string} filePath  caminho absoluto do arquivo
 * @param {string} [ffprobePath]  default "ffprobe"
 * @param {number} [ttlMs]  TTL do cache em ms (default 60000)
 * @returns {Promise<Object>} JSON cru do ffprobe
 */
export function cachedFFProbe(filePath, ffprobePath = "ffprobe", ttlMs = 60_000) {
  if (!filePath) return runFFProbe(filePath, ffprobePath);

  const key = `${filePath}::${ffprobePath}`;

  if (_cache.has(key)) return _cache.get(key).promise;

  const promise = runFFProbe(filePath);
  const timer = setTimeout(() => _cache.delete(key), ttlMs);
  if (timer.unref) timer.unref(); // não bloqueia o event loop no Node
  _cache.set(key, { promise, timer });

  return promise;
}

/** Limpa o cache manualmente (útil em testes). */
export function clearFFProbeCache() {
  for (const { timer } of _cache.values()) clearTimeout(timer);
  _cache.clear();
}
