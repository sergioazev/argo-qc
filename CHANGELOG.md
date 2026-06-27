---
domain: unclassified
date: 2026-05-24
status: work-in-progress
---
# CHANGELOG — ARGO QC

Todas as ondas de desenvolvimento do projeto (migração e expansão do legado).

---

## [0.2.0] — 2026-05-07

### U-6-B — Documentação final
- `README.md` reescrito: arquitetura completa, CLI, API, smokes, exportação, vereditos, Cinemateca
- `CHANGELOG.md` criado

### U-6-A — Limpeza do workspace
- Pastas `_archive_qc_app_install` (242 MB) e `_archive_v4_protos` (200 KB) movidas para fora do workspace → `../../../_argo_migration_archives/`
- Migração concluída; arquivos legados não são mais necessários no workspace ativo

---

## [0.1.9] — 2026-05-07

### U-5-D — Smoke Export
- `smoke-export.js`: pipeline completo de exportação
  - Bloco A (sempre): geração DOCX → validação ZIP → `textutil -info` "Office Open XML format"
  - Bloco B (condicional): LibreOffice headless DOCX→PDF; SKIP limpo com instruções de install se ausente
  - 32/32 checks OK

---

## [0.1.8] — 2026-05-07

### U-5-C — PDF Writer
- `src/qc/reports/pdf-writer.js`: laudo QC de 1 página em PDF puro (ISO 32000), zero deps
  - Cabeçalho ARGO QC, info do arquivo, caixa de veredito colorida, tabela de checks, rodapé
  - Encoding Latin-1 + octal-escape para PT-BR completo
  - Suporte a APROVADO / CONDICIONAL / REJEITADO com cores distintas
  - Fail/warn aparecem primeiro na tabela; excesso reportado como "mais N omitidos"
- `smoke-pdf.js`: 63/63 checks — estrutura PDF, `/Length` exato, conteúdo por veredito, edge cases

---

## [0.1.7] — 2026-05-06

### U-5-B — Ficha Generator
- `src/qc/reports/ficha-generator.js`: DOCX da Ficha Técnica de Depósito Legal (Cinemateca Brasileira)
  - Seções: cabeçalho, identificação da obra, specs técnicas, checklist QC, veredito, lembretes
  - DCP obrigatória apenas para `tipo === 'cinema'`; lembretes completos do Manual 2025
- `smoke-ficha.js`: 44/44 checks — dois perfis (cinema REJEITADO, TV CONDICIONAL), edge cases

---

## [0.1.6] — 2026-05-06

### U-5-A — DOCX Writer
- `src/qc/reports/docx-writer.js`: migrado de CommonJS para ESM, zero deps (`node:zlib` apenas)
  - API: `buildDocx`, `para`, `heading`, `table`, `emptyPara`, `pageBreak`, `esc`
  - ZIP + OOXML montados manualmente; abre em Word, LibreOffice, Pages e Google Docs
- `smoke-reports.js`: 54/54 checks — ZIP, estrutura XML, edge cases

---

## [0.1.5] — 2026-05-03

### U-4-C — Smoke E2E Onda U-4
- `smoke-e2e.js`: 55 checks lógicos + 21 E2E nos 7 perfis QC

### U-4-B — UI completa
- `src/renderer/index.html` + `app.js`: dropdown 7 perfis, verdictBar, abas Resumo/Markers/Compliance

### U-4-A — runFullQC + IPC
- `src/qc/core/runFullQC.js`: orquestra heavy + cinemateca + veredito
  - Suporte a `AbortSignal` para cancelamento gracioso
- IPC handlers: `qc:full`, `qc:cancel`, `qc:listProfiles`
- `cli.js`: CLI com `--list-templates` / `--list-profiles` / `--help`

---

## [0.1.4] — 2026-05-02

### U-3-C — Smoke pipeline integrado
- `smoke-verdict.js`: E2E heavy + cinemateca + veredito

### U-3-B — Veredito
- `src/qc/verdict/computeScore.js`: score 0–100
- `src/qc/verdict/computeVerdict.js`: `computeVerdict` + `buildSummary` (APROVADO / CONDICIONAL / REJEITADO)

### U-3-A — Cinemateca Brasileira
- `src/qc/cinemateca/_common.js`: helpers compartilhados (bit depth, codec, sample rate, lembretes)
- `src/qc/cinemateca/matrizCinema.js`: checklist Depósito Legal cinema (DCI)
- `src/qc/cinemateca/matrizTV.js`: checklist Depósito Legal TV (MKV/FFV1)

---

## [0.1.3] — 2026-05-01

### U-2-E — runHeavyQC
- `src/qc/core/runHeavyQC.js`: orquestra 10 checks em `Promise.all`

### U-2-D — Checks finais
- `src/qc/checks/silence.js`, `clipping.js`, `stutter.js`, `container.js`

### U-2-C — Checks de sinal
- `src/qc/checks/signalstats.js`, `gop.js`

### U-2-B — Checks de vídeo
- `src/qc/checks/black.js`, `freeze.js`, `idet.js`

### U-2-A — Loudness
- `src/qc/checks/loudness.js`: EBU R128 via `ebur128` + `astats`

---

## [0.1.2] — 2026-04-30

### U-1-C — Smoke regression
- `smoke-heavy.js`: 34 fixtures legacy↔novo — todos passando

### U-1-B — Parsers
- `src/qc/parsers/ffmpegParsers.js`: 13 parsers stdout ffmpeg migrados de CommonJS para ESM

### U-1-A — Presets
- `src/qc/presets/qcProfiles.js`: 7 perfis QC + `listProfiles()` + `getProfile()` migrados para ESM

---

## [0.1.1] — 2026-04-30

### U-0 — Snapshot e arquivamento
- Raiz oficial `[[[[[[[[ARGO]]]]]]]]-qc/` consolidada como único workspace ativo
- Legados `_archive_qc_app_install/` e `_archive_v4_protos/` arquivados para referência
- `[[Projects/argonautas/[[Projects/argonautas/[[Projects/argonautas/[[Projects/argonautas/CLAUDE|CLAUDE]]|[[Projects/argonautas/CLAUDE|CLAUDE]]]]|[[Projects/argonautas/[[Projects/argonautas/CLAUDE|CLAUDE]]|[[Projects/argonautas/CLAUDE|CLAUDE]]]]]]|[[Projects/argonautas/[[Projects/argonautas/[[Projects/argonautas/CLAUDE|CLAUDE]]|[[Projects/argonautas/CLAUDE|CLAUDE]]]]|[[Projects/argonautas/[[Projects/argonautas/CLAUDE|CLAUDE]]|[[Projects/argonautas/CLAUDE|CLAUDE]]]]]]]].md` inicial criado com mapa de ondas e convenções de trabalho
