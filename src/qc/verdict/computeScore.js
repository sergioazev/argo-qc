// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Score % (Onda U-3-B)
//
//  Função pura. Calcula a nota percentual de um array de checks.
//
//  Fórmula extraída de main.js linha 627-628 (legado), preservada:
//      scored = checks excluindo result === 'info'
//      score  = scored.length > 0
//             ? Math.round(passes.length / scored.length * 100)
//             : 100   (se só houver infos, considera 100)
//
//  Notas de design:
//    - Lembretes informativos (info) NÃO entram no denominador. Faz
//      sentido: "formulários obrigatórios" não deve diluir o score
//      técnico do arquivo.
//    - Warns e fails NÃO contam como acerto — só passes contam.
//    - Math.round arredonda meio-pra-cima.
// ═══════════════════════════════════════════════════════════════════

/**
 * @param {Object[]} checks  array de checks no formato mk(...)
 * @returns {number}         score 0–100 inteiro
 */
export function computeScore(checks) {
  const arr = Array.isArray(checks) ? checks : [];
  const passes = arr.filter(c => c?.result === "pass").length;
  // scored: descarta info E null/undefined (consistência com filtros de passes/warns/fails)
  const scored = arr.filter(c => c && c.result !== "info").length;
  return scored > 0 ? Math.round(passes / scored * 100) : 100;
}
