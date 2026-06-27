// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Veredito + Summary (Onda U-3-B)
//
//  Veredito automático a partir do array de checks.
//
//  Lógica extraída de main.js linhas 621-631 (buildSummary), preservada
//  byte-a-byte:
//
//      crits  = checks fail com severity='critical'
//      verdict = crits.length > 0          → REJEITADO
//              : fails > 0 OU warns > 0    → CONDICIONAL
//              :                             APROVADO
//
//  Significado em produção:
//    - APROVADO    : entrega pode ir como está
//    - CONDICIONAL : entrega aceitável MAS com ressalvas técnicas;
//                    revisar warns/fails não-críticos antes de assinar
//    - REJEITADO   : tem fail crítico (codec errado, container errado,
//                    timestamps quebrados, clipping…). Não entregar.
//
//  API:
//      computeVerdict(checks)  → "APROVADO" | "CONDICIONAL" | "REJEITADO"
//      buildSummary(checks)    → objeto completo { verdict, score, ... }
// ═══════════════════════════════════════════════════════════════════

import { computeScore } from "./computeScore.js";

/**
 * @param {Object[]} checks
 * @returns {"APROVADO"|"CONDICIONAL"|"REJEITADO"}
 */
export function computeVerdict(checks) {
  const arr = Array.isArray(checks) ? checks : [];
  const fails = arr.filter(c => c?.result === "fail");
  const crits = fails.filter(c => c?.severity === "critical");
  const warns = arr.filter(c => c?.result === "warn");

  if (crits.length > 0) return "REJEITADO";
  if (fails.length > 0 || warns.length > 0) return "CONDICIONAL";
  return "APROVADO";
}

/**
 * Sumário completo: veredito + score + contadores por categoria.
 * Retorna shape compatível com main.js linha 630 do legado.
 *
 * @param {Object[]} checks
 * @returns {{
 *   verdict: "APROVADO"|"CONDICIONAL"|"REJEITADO",
 *   score: number,
 *   total: number,
 *   fails: number,
 *   crits: number,
 *   warns: number,
 *   passes: number,
 *   infos: number
 * }}
 */
export function buildSummary(checks) {
  // descarta null/undefined logo no início — torna toda a contagem consistente
  const arr    = Array.isArray(checks) ? checks.filter(Boolean) : [];
  const fails  = arr.filter(c => c.result === "fail");
  const crits  = fails.filter(c => c.severity === "critical");
  const warns  = arr.filter(c => c.result === "warn");
  const passes = arr.filter(c => c.result === "pass");
  const infos  = arr.filter(c => c.result === "info");

  return {
    verdict: computeVerdict(arr),
    score:   computeScore(arr),
    total:   arr.length,
    fails:   fails.length,
    crits:   crits.length,
    warns:   warns.length,
    passes:  passes.length,
    infos:   infos.length,
  };
}
