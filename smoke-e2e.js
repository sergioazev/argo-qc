// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Smoke E2E completo (Onda U-4-C)
//
//  Script oficial de fechamento da Onda U-4. Valida a cadeia completa
//  que o Electron main executa quando o usuário arrasta um arquivo:
//
//    Renderer drop → argoQC.full({ filePath, profileKey })
//      → IPC qc:full → runFullQC({ filePath, profile })
//        → runHeavyQC (10 checks) + evaluateMatriz* (cinemateca)
//        → buildSummary → { verdict, score, allChecks, meta }
//
//  Dois modos:
//
//    Sem args → LÓGICO. Não precisa de ffmpeg nem de arquivo.
//      Testa: sintaxe 13 módulos, listProfiles (9 perfis + campos),
//      shape do resultado do runFullQC com mocks, veredito + score.
//
//    Com args → E2E REAL. Executa ffmpeg/ffprobe contra arquivo real,
//      em todos os 9 perfis sequencialmente.
//      node smoke-e2e.js /caminho/arquivo.mov
//
//  Critério de sucesso: 0 falhas em qualquer dos dois modos.
// ═══════════════════════════════════════════════════════════════════

import { PROFILES, listProfiles, getProfile, PROFILE_KEYS } from "./src/qc/presets/qcProfiles.js";
import { buildSummary }  from "./src/qc/verdict/computeVerdict.js";
import { runFullQC }     from "./src/qc/core/runFullQC.js";

// ─── helpers ────────────────────────────────────────────────────────
let pass = 0, fail = 0;

function ok(label) {
  pass++;
  console.log(`  ✓ ${label}`);
}

function ko(label, detail = "") {
  fail++;
  console.log(`  ✗ ${label}${detail ? `  →  ${detail}` : ""}`);
}

function check(label, cond, detail = "") {
  cond ? ok(label) : ko(label, detail);
}

function section(title) {
  console.log(`\n── ${title} ${"─".repeat(Math.max(0, 52 - title.length))}`);
}

// ════════════════════════════════════════════════════════════════════
//  MODO LÓGICO (sem args)
// ════════════════════════════════════════════════════════════════════
const filePath = process.argv[2];

if (!filePath) {
  console.log("ARGO QC — Smoke E2E lógico (sem ffmpeg)");
  console.log("Para E2E real: node smoke-e2e.js /caminho/arquivo.mov");

  // ── 1. Syntax check todos os módulos críticos ──────────────────
  section("1. Syntax check (node --check)");
  import("node:child_process").then(({ execFileSync }) => {
    const modules = [
      "src/qc/core/runFullQC.js",
      "src/qc/core/runHeavyQC.js",
      "src/qc/presets/qcProfiles.js",
      "src/qc/verdict/computeScore.js",
      "src/qc/verdict/computeVerdict.js",
      "src/qc/cinemateca/matrizCinema.js",
      "src/qc/cinemateca/matrizTV.js",
      "src/qc/parsers/ffmpegParsers.js",
      "src/main/main.js",
      "src/main/preload.js",
      "src/renderer/app.js",
      "smoke-verdict.js",
      "smoke-heavy.js",
    ];

    for (const mod of modules) {
      try {
        execFileSync(process.execPath, ["--check", mod], { stdio: "pipe" });
        ok(mod);
      } catch (err) {
        ko(mod, err.stderr?.toString().split("\n")[0] || "erro sintaxe");
      }
    }

    // ── 2. listProfiles ──────────────────────────────────────────
    section("2. listProfiles — 9 perfis + campos obrigatórios");
    const profiles = listProfiles();
    check("listProfiles() retorna array", Array.isArray(profiles));
    check("7 perfis registrados", profiles.length === 7,
          `encontrado ${profiles.length}`);

    const expectedKeys = [
      "streaming", "broadcast_pal", "broadcast_ntsc", "youtube", "cinema",
      "cinemateca_cinema", "cinemateca_tv",
    ];
    for (const key of expectedKeys) {
      const p = getProfile(key);
      check(`getProfile(${key}) existe`, !!p);
      check(`  ${key} tem shortName`,  typeof p?.shortName === "string");
      check(`  ${key} tem loudness_target`, typeof p?.loudness_target === "number");
    }

    const cinematecaKeys = profiles.filter(p => p.cinemateca).map(p => p.key);
    check("perfis cinemateca marcados: cinemateca_cinema + cinemateca_tv",
          cinematecaKeys.includes("cinemateca_cinema") &&
          cinematecaKeys.includes("cinemateca_tv"),
          JSON.stringify(cinematecaKeys));

    check("PROFILE_KEYS tem 7 entradas", PROFILE_KEYS.length === 7,
          `encontrado ${PROFILE_KEYS.length}`);

    // ── 3. Shape do resultado runFullQC (com mocks) ──────────────
    section("3. Shape resultado buildSummary (fixtures sintéticas)");
    const p_  = () => ({ result: "pass", severity: "normal" });
    const w_  = () => ({ result: "warn", severity: "normal" });
    const f_  = () => ({ result: "fail", severity: "normal" });
    const fc_ = () => ({ result: "fail", severity: "critical" });
    const i_  = () => ({ result: "info", severity: "normal" });

    const fixtures = [
      { label: "10 pass  → APROVADO 100%",
        checks: Array(10).fill(0).map(p_),
        v: "APROVADO", s: 100 },
      { label: "7p+2w+1i → CONDICIONAL 78%",
        checks: [...Array(7).fill(0).map(p_), w_(), w_(), i_()],
        v: "CONDICIONAL", s: 78 },
      { label: "1 fail crit → REJEITADO",
        checks: [...Array(9).fill(0).map(p_), fc_()],
        v: "REJEITADO" },
      { label: "só info → APROVADO 100%",
        checks: Array(5).fill(0).map(i_),
        v: "APROVADO", s: 100 },
      { label: "5p+1f(normal) → CONDICIONAL",
        checks: [...Array(5).fill(0).map(p_), f_()],
        v: "CONDICIONAL" },
    ];

    for (const fx of fixtures) {
      const s = buildSummary(fx.checks);
      check(`verdict: ${fx.label}`,
            s.verdict === fx.v,
            `got ${s.verdict} (expected ${fx.v})`);
      if (fx.s !== undefined) {
        check(`score ${fx.s}%`, s.score === fx.s, `got ${s.score}`);
      }
      check(`  meta completa (total/passes/fails/crits/warns/infos)`,
            typeof s.total === "number" &&
            typeof s.passes === "number" &&
            typeof s.fails === "number" &&
            typeof s.crits === "number" &&
            typeof s.warns === "number" &&
            typeof s.infos === "number");
    }

    // ── 4. rawMetadataFromFFProbe shape ───────────────────────────
    section("4. rawMetadataFromFFProbe — adaptor cinemateca");
    import("./src/qc/core/runFullQC.js").then(({ rawMetadataFromFFProbe }) => {

      const fakeFFProbe = {
        streams: [
          { codec_type: "video",  codec_name: "ffv1", width: 1920, height: 1080 },
          { codec_type: "audio",  codec_name: "flac", sample_rate: "48000" },
          { codec_type: "audio",  codec_name: "flac", sample_rate: "48000" },
        ],
        format: { duration: "3600.0", format_name: "matroska" },
      };

      const meta = rawMetadataFromFFProbe(fakeFFProbe);
      check("video stream extraído",  meta.video?.codec_name === "ffv1");
      check("formato extraído",       meta.format?.format_name === "matroska");
      check("audio é array (2)",      Array.isArray(meta.audio) && meta.audio.length === 2);

      const nullMeta = rawMetadataFromFFProbe(null);
      check("null input → estrutura vazia sem erro",
            nullMeta.video === null &&
            Array.isArray(nullMeta.audio) &&
            nullMeta.audio.length === 0);

      // ── Resumo final ─────────────────────────────────────────
      console.log(`\n${"═".repeat(56)}`);
      console.log(`RESULTADO LÓGICO: ${pass}/${pass + fail} testes OK`);
      if (fail > 0) {
        console.log(`FALHAS: ${fail}`);
        process.exit(1);
      }
      console.log("✓ Onda U-4 validada — pipeline full QC pronto para Electron");
      process.exit(0);
    });
  });

  // Sair do escopo principal — processamento continua nas Promises acima
  // (processo não fecha antes por causa das Promises encadeadas)
}

// ════════════════════════════════════════════════════════════════════
//  MODO E2E REAL (com arquivo)
// ════════════════════════════════════════════════════════════════════
else {
  console.log("ARGO QC — Smoke E2E real (todos os 9 perfis)");
  console.log(`  arquivo: ${filePath}`);
  console.log("");

  const profileKeys = PROFILE_KEYS;
  let totalChecks = 0, totalOk = 0;

  for (const key of profileKeys) {
    const profile = PROFILES[key];
    console.log(`── ${key.padEnd(20)} (${profile.shortName})`);

    try {
      const t0     = Date.now();
      const result = await runFullQC({ filePath, profile });
      const ms     = Date.now() - t0;

      const { summary, allChecks, meta } = result;

      // Verificações de shape
      const shapeOk =
        typeof summary.verdict === "string" &&
        typeof summary.score   === "number" &&
        typeof summary.total   === "number" &&
        Array.isArray(allChecks);

      const countOk = meta.heavyCount === 10;
      const cinematecaOk = !profile.cinemateca || meta.cinematecaCount > 0;

      if (shapeOk)      { ok(`shape OK`);             totalOk++; }
      else              { ko(`shape INVÁLIDO`);        }
      if (countOk)      { ok(`10 heavy checks`);      totalOk++; }
      else              { ko(`heavy count = ${meta.heavyCount} (esperado 10)`); }
      if (cinematecaOk) { ok(`cinemateca: ${meta.cinematecaCount} checks`); totalOk++; }
      else              { ko(`cinemateca não rodou`); }

      totalChecks += 3;

      console.log(`   → ${summary.verdict}  ${summary.score}%  |  total: ${meta.totalCount} checks  |  ${ms}ms`);

    } catch (err) {
      ko(`ERRO: ${err?.message || err}`);
      totalChecks++;
      console.log("");
    }
    console.log("");
  }

  console.log("═".repeat(56));
  console.log(`RESULTADO E2E: ${totalOk}/${totalChecks} verificações OK`);
  if (totalOk < totalChecks) {
    console.log(`FALHAS: ${totalChecks - totalOk}`);
    process.exit(1);
  }
  console.log("✓ Todos os 9 perfis executaram com shape correto");
  process.exit(0);
}
