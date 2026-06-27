// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke E2E integrado: Heavy + Cinemateca + Veredito (U-3-C)
//
//  Encadeia tudo o que foi construído na Onda U-2 e U-3:
//
//    1) runHeavyQC(filePath, profile)        → 10 heavy checks (ffmpeg)
//    2) se profile.cinemateca:                 (matrizCinema OR matrizTV)
//       evaluateMatriz*(rawMetadata, profile) → ~11–13 checks Cinemateca
//    3) buildSummary([...heavy, ...cinemat])  → veredito + score
//
//  Dois modos:
//
//    Sem args → smoke LÓGICO. Testa o pipeline com fixtures sintéticas
//    sem rodar ffmpeg. Cobre 5 cenários cobrindo APROVADO/CONDICIONAL/
//    REJEITADO em diferentes combinações.
//
//    Com args → E2E REAL. Roda contra arquivo:
//      node smoke-verdict.js /caminho/arquivo.mov [profile_key]
//    Se profile é cinemateca_*, roda também o módulo de matriz.
// ═══════════════════════════════════════════════════════════════════

// Onda U-4-A 2026-05-02: pipeline migrado para src/qc/core/runFullQC.js.
// Smoke importa direto o módulo formal — mantém regression e elimina duplicação.
import { runFullQC }              from "./src/qc/core/runFullQC.js";
import { buildSummary }           from "./src/qc/verdict/computeVerdict.js";
import { PROFILES, listProfiles } from "./src/qc/presets/qcProfiles.js";

/**
 * Wrapper local que usa o runFullQC formal. Mantém a assinatura antiga
 * para não quebrar o resto do smoke.
 */
async function runFullQCPipeline(args) {
  return runFullQC(args);
}

// ════════════════════════════════════════════════════════════════════
//  Modo LÓGICO (sem args)
// ════════════════════════════════════════════════════════════════════
const filePath = process.argv[2];
const profileKey = process.argv[3] || "streaming";

if (!filePath) {
  console.log("Smoke lógico (sem ffmpeg) — pipeline integrado heavy + cinemateca + verdict");
  console.log("Para E2E contra arquivo real:");
  console.log("  node smoke-verdict.js /caminho/arquivo.mov [profile]");
  console.log(`  Profiles: ${listProfiles().map(p => p.key).join(", ")}`);
  console.log("");

  // Fixtures: simular outputs de heavy + cinemateca
  const p = (sev = "normal") => ({ result: "pass", severity: sev });
  const w = ()              => ({ result: "warn", severity: "normal" });
  const f = (sev = "normal") => ({ result: "fail", severity: sev });
  const fc = ()             => ({ result: "fail", severity: "critical" });
  const i = ()              => ({ result: "info", severity: "normal" });

  const cases = [
    {
      lab: "streaming perfeito (10 heavy pass)",
      heavy: Array(10).fill().map(p),
      cinemateca: [],
      expectVerdict: "APROVADO",
    },
    {
      lab: "streaming 7 pass + 2 warn + 1 info heavy",
      heavy: [...Array(7).fill().map(p), w(), w(), i()],
      cinemateca: [],
      expectVerdict: "CONDICIONAL",
    },
    {
      lab: "cinemateca_tv com 1 fail crit (codec wrong)",
      heavy: Array(10).fill().map(p),
      cinemateca: [
        fc(), // cb_codec fail crit
        ...Array(8).fill().map(p),
        i(), i(), i(), i(), // 4 lembretes
      ],
      expectVerdict: "REJEITADO",
    },
    {
      lab: "cinemateca_cinema sem fails (CONDICIONAL por warn DCI)",
      heavy: [...Array(8).fill().map(p), w(), w()],
      cinemateca: [
        ...Array(5).fill().map(p), // bit depth, audio codec, sample rate, audio bits, container info
        w(), // res DCI warn
        i(), i(), i(), i(), i(), // 5 lembretes
      ],
      expectVerdict: "CONDICIONAL",
    },
    {
      lab: "tudo perfeito streaming + sem cinemateca",
      heavy: [...Array(8).fill().map(p), i(), i()],
      cinemateca: [],
      expectVerdict: "APROVADO",
    },
  ];

  let pass = 0, fail = 0;
  for (const c of cases) {
    const all = [...c.heavy, ...c.cinemateca];
    const summary = buildSummary(all);
    const ok = summary.verdict === c.expectVerdict;
    if (ok) pass++; else fail++;
    console.log((ok ? "  ✓" : "  ✗"), c.lab);
    console.log(`     heavy: ${c.heavy.length} | cinemateca: ${c.cinemateca.length} | total: ${all.length}`);
    console.log(`     veredito: ${summary.verdict} (esperado ${c.expectVerdict}) | score: ${summary.score}%`);
    console.log(`     p:${summary.passes} w:${summary.warns} f:${summary.fails} c:${summary.crits} i:${summary.infos}`);
    if (!ok) console.log("     summary completo:", JSON.stringify(summary));
    console.log("");
  }

  console.log(`RESULTADO: ${pass}/${cases.length} cenários OK`);
  if (fail) process.exit(1);
  console.log("✓ Pipeline integrado heavy + cinemateca + verdict funcionando");
  process.exit(0);
}

// ════════════════════════════════════════════════════════════════════
//  Modo E2E REAL
// ════════════════════════════════════════════════════════════════════
const profile = PROFILES[profileKey];
if (!profile) {
  console.error(`Profile desconhecido: ${profileKey}`);
  console.error(`Disponíveis: ${listProfiles().map(p => p.key).join(", ")}`);
  process.exit(1);
}

console.log("Full QC Pipeline E2E");
console.log(`  arquivo : ${filePath}`);
console.log(`  profile : ${profileKey} (${profile.shortName})`);
console.log(`  cinemat.: ${profile.cinemateca ? `sim (${profile.tipo})` : "não"}`);
console.log("");

const t0 = Date.now();
const result = await runFullQCPipeline({ filePath, profile });
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

console.log(`Concluído em ${elapsed}s. Total frames: ${result.meta.totalFrames}`);
console.log("");

console.log("=== HEAVY CHECKS (10) ===");
for (const c of result.heavyChecks) {
  const tag = c.result === "pass" ? "✓" : c.result === "warn" ? "!" : c.result === "fail" ? "✗" : "·";
  console.log(`  [${tag} ${(c.result || "?").padEnd(4)}] ${c.id.padEnd(12)} ${c.name}`);
}

if (result.cinematecaChecks.length) {
  console.log("");
  console.log(`=== CINEMATECA CHECKS (${result.cinematecaChecks.length}) ===`);
  for (const c of result.cinematecaChecks) {
    const tag = c.result === "pass" ? "✓" : c.result === "warn" ? "!" : c.result === "fail" ? "✗" : "·";
    console.log(`  [${tag} ${(c.result || "?").padEnd(4)}] ${c.id.padEnd(14)} ${c.name}`);
  }
}

console.log("");
console.log("=== VEREDITO FINAL ===");
console.log(`  ★ ${result.summary.verdict}  ${result.summary.score}%`);
console.log(`  total: ${result.summary.total} (pass:${result.summary.passes} warn:${result.summary.warns} fail:${result.summary.fails} crit:${result.summary.crits} info:${result.summary.infos})`);
