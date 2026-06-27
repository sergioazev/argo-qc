// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke do engine pesado (Onda U-2-E)
//
//  Dois modos:
//
//    1) Sem args → roda smoke LÓGICO (sem ffmpeg). Testa o agregador
//       aggregateChecks com fixtures de checks falsos cobrindo todos
//       os caminhos possíveis (PASS/WARNING/FAIL/INFO).
//
//    2) Com args → roda runHeavyQC contra arquivo real:
//          node smoke-heavy.js /caminho/arquivo.mov [profile_key]
//       Profile padrão: streaming. Outros: broadcast_pal, broadcast_ntsc,
//       youtube, cinema, cinemateca_cinema, cinemateca_tv.
// ═══════════════════════════════════════════════════════════════════

import { aggregateChecks, runHeavyQC } from "./src/qc/core/runHeavyQC.js";
import { PROFILES, listProfiles } from "./src/qc/presets/qcProfiles.js";

const filePath = process.argv[2];
const profileKey = process.argv[3] || "streaming";

if (!filePath) {
  // ───── modo LÓGICO ─────
  console.log("Smoke lógico (sem ffmpeg) — testando aggregateChecks");
  console.log("Para testar contra arquivo real:");
  console.log("  node smoke-heavy.js /caminho/arquivo.mov [profile]");
  console.log(`  Profiles: ${listProfiles().map(p => p.key).join(", ")}`);
  console.log("");

  const cases = [
    {
      lab: "10 checks all pass",
      checks: Array.from({ length: 10 }, () => ({ result: "pass" })),
      expect: { pass: 10, warn: 0, fail: 0, info: 0, total: 10, status: "PASS" }
    },
    {
      lab: "8 pass + 2 warn",
      checks: [
        ...Array.from({ length: 8 }, () => ({ result: "pass" })),
        { result: "warn" }, { result: "warn" }
      ],
      expect: { pass: 8, warn: 2, fail: 0, info: 0, total: 10, status: "WARNING" }
    },
    {
      lab: "1 fail (sobrepõe warn e info)",
      checks: [
        { result: "pass" }, { result: "pass" }, { result: "warn" },
        { result: "info" }, { result: "fail" }
      ],
      expect: { pass: 2, warn: 1, fail: 1, info: 1, total: 5, status: "FAIL" }
    },
    {
      lab: "só info → status INFO",
      checks: [{ result: "info" }, { result: "info" }],
      expect: { pass: 0, warn: 0, fail: 0, info: 2, total: 2, status: "INFO" }
    },
    {
      lab: "info + pass → PASS",
      checks: [{ result: "info" }, { result: "pass" }],
      expect: { pass: 1, warn: 0, fail: 0, info: 1, total: 2, status: "PASS" }
    },
    {
      lab: "array vazio",
      checks: [],
      expect: { pass: 0, warn: 0, fail: 0, info: 0, total: 0, status: "PASS" }
    },
    {
      lab: "checks malformados (filtrados)",
      checks: [null, undefined, { result: "pass" }, { result: "xyz" }, {}],
      expect: { pass: 1, warn: 0, fail: 0, info: 0, total: 5, status: "PASS" }
    },
  ];

  let pass = 0, fail = 0;
  for (const c of cases) {
    const got = aggregateChecks(c.checks);
    const ok = JSON.stringify(got) === JSON.stringify(c.expect);
    if (ok) pass++; else fail++;
    console.log((ok ? "  ✓" : "  ✗"), c.lab, "→", got.status,
      `(p:${got.pass} w:${got.warn} f:${got.fail} i:${got.info})`);
    if (!ok) {
      console.log("     esperado:", JSON.stringify(c.expect));
      console.log("     obtido  :", JSON.stringify(got));
    }
  }

  console.log("");
  console.log(`RESULTADO: ${pass}/${cases.length} cenários do agregador OK`);
  if (fail) process.exit(1);
  console.log("✓ aggregateChecks blindado contra entradas malformadas");
  process.exit(0);
}

// ───── modo E2E real ─────
const profile = PROFILES[profileKey];
if (!profile) {
  console.error(`Profile desconhecido: ${profileKey}`);
  console.error(`Disponíveis: ${listProfiles().map(p => p.key).join(", ")}`);
  process.exit(1);
}

console.log(`Heavy QC E2E`);
console.log(`  arquivo: ${filePath}`);
console.log(`  profile: ${profileKey} (${profile.shortName})`);
console.log("");

const t0 = Date.now();
const result = await runHeavyQC({ filePath, profile });
const elapsed = ((Date.now() - t0) / 1000).toFixed(1);

console.log(`Concluído em ${elapsed}s. Total frames: ${result.meta.totalFrames}`);
console.log("");
console.log("=== CHECKS ===");
for (const c of result.checks) {
  const tag = c.result === "pass" ? "✓" : c.result === "warn" ? "!" : c.result === "fail" ? "✗" : "·";
  console.log(`  [${tag} ${(c.result || "?").padEnd(4)}] ${c.id.padEnd(12)} ${c.name}`);
  console.log(`              value : ${c.value}`);
  if (c.expected) console.log(`              expect: ${c.expected}`);
  if (c.detail)   console.log(`              detail: ${c.detail}`);
}
console.log("");
console.log("=== SUMMARY ===");
console.log(`  status: ${result.summary.status}`);
console.log(`  pass:${result.summary.pass} warn:${result.summary.warn} fail:${result.summary.fail} info:${result.summary.info} total:${result.summary.total}`);
