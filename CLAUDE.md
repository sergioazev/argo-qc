---
domain: unclassified
date: 2026-05-24
status: work-in-progress
---
# ARGO QC — Contexto para Claude Code

**Projeto:** App Electron desktop de Quality Control audiovisual (read-only).
**Dono:** Sergio / Argonautas — produtor audiovisual brasileiro, não-coder.
**Idioma de trabalho:** PT-BR em tudo (comentários, mensagens, relatórios).

---

## Estado atual (2026-05-07)

**✅ PROJETO CONCLUÍDO — todas as ondas U-0 a U-6-B entregues.**

| Onda  | Tema                                                              | Status        |
|-------|-------------------------------------------------------------------|---------------|
| U-0   | Snapshot: argo-qc raiz oficial + arquivar legados                | ✅ 2026-04-30 |
| U-1-A | Migrar presets.js (7 PROFILES) → `src/qc/presets/qcProfiles.js` | ✅ 2026-04-30 |
| U-1-B | Migrar parsers.js (13 parsers) → `src/qc/parsers/ffmpegParsers.js` | ✅ 2026-04-30 |
| U-1-C | Smoke regression 34 fixtures legacy↔novo                         | ✅ 2026-04-30 |
| U-2-A | loudness.js                                                       | ✅ 2026-04-30 |
| U-2-B | black.js + freeze.js + idet.js                                    | ✅ 2026-05-01 |
| U-2-C | signalstats.js + gop.js                                           | ✅ 2026-05-01 |
| U-2-D | silence.js + clipping.js + stutter.js + container.js             | ✅ 2026-05-01 |
| U-2-E | runHeavyQC.js — orquestra 10 checks em paralelo                   | ✅ 2026-05-01 |
| U-3-A | cinemateca/_common.js + matrizCinema.js + matrizTV.js             | ✅ 2026-05-01 |
| U-3-B | verdict/computeScore.js + computeVerdict.js                       | ✅ 2026-05-01 |
| U-3-C | smoke-verdict.js E2E pipeline heavy+cinemateca+verdict            | ✅ 2026-05-02 |
| U-4-A | runFullQC.js + IPC qc:full + qc:cancel + qc:listProfiles          | ✅ 2026-05-03 |
| U-4-B | UI: dropdown 7 perfis + verdictBar + abas Resumo/Markers/Compliance | ✅ 2026-05-03 |
| U-4-C | smoke-e2e.js 55/55 lógico + 21/21 E2E 7 perfis                   | ✅ 2026-05-03 |
| U-5-A | docx-writer.js CJS→ESM zero-dep → `src/qc/reports/`             | ✅ 2026-05-06 |
| U-5-B | ficha-generator.js (Cinemateca DOCX) — 44/44 smoke               | ✅ 2026-05-06 |
| U-5-C | pdf-writer.js 1-página (Laudo) — 63/63 smoke                     | ✅ 2026-05-07 |
| U-5-D | smoke-export.js DOCX+textutil — 32/32 smoke                      | ✅ 2026-05-07 |
| U-6-A | _archive_* movidos para `../../../_argo_migration_archives/`     | ✅ 2026-05-07 |
| U-6-B | README.md + CHANGELOG.md finais                                   | ✅ 2026-05-07 |

---

## Convenções de trabalho (NÃO negociáveis)

### 1. Ondas sequenciais
- Cada onda é um pacote coeso. Fechar uma antes de abrir a próxima.
- Comandos típicos do Sergio: `"executar U-5-B"`, `"fechar"`, `"seguir"`.
- Ao receber comando curto: olhar estado atual e agir direto, sem pedir confirmação.

### 2. Smoke-test obrigatório antes de fechar qualquer onda
- `node --check` em todos os arquivos tocados.
- Rodar o smoke script correspondente. Resultado deve ser **N/N OK**.
- Se quebrar 1 test: corrigir antes de fechar.
- Smokes ficam na raiz: `smoke-heavy.js`, `smoke-verdict.js`, `smoke-e2e.js`, `smoke-reports.js`.

### 3. Zero dependências externas
- App roda empacotado como Electron. Cada dep infla o instalador.
- `docx-writer.js` usa apenas `node:zlib` (built-in) — ZIP + OOXML manual.
- Antes de sugerir `npm install`, tentar implementar manualmente.
- Única exceção aceitável: ferramentas externas invocadas via `spawn` (ffmpeg, ffprobe, MediaInfo).

### 4. Relatório de fechamento de onda
Ao fechar uma onda, entregar nesta ordem:
1. Arquivos entregues (caminho relativo + 1 linha do que faz)
2. Verificação (`node --check` OK + smoke N/N)
3. Particularidades (decisões importantes)
4. Próxima onda — qual é + pergunta se segue direto

---

## Estrutura do projeto

```
argo-qc/                          ← raiz oficial única (não tocar em _archive_*)
├── package.json                  (type: module, main: src/main/main.js)
├── CLAUDE.md                     (este arquivo)
├── smoke.js                      (metadata pipeline, legado)
├── smoke-heavy.js                (10 heavy checks, dual-mode)
├── smoke-verdict.js              (pipeline integrado heavy+cinemateca+verdict)
├── smoke-e2e.js                  (U-4-C: smoke oficial Onda U-4, 55+21 checks)
├── smoke-reports.js              (U-5-A: smoke docx-writer, 54 checks)
├── policies/                     (XMLs MediaConch para unifyTechnicalMetadata)
└── src/
    ├── main/
    │   ├── main.js               (Electron main + IPC: qc:unify, qc:full, qc:cancel, qc:listProfiles)
    │   └── preload.js            (expõe window.argoQC: unify, full, cancel, listProfiles)
    ├── renderer/
    │   ├── index.html            (UI: dropzone, select perfil, verdictBar, abas)
    │   ├── app.js                (renderer: Promise.all(unify+full), tabs, renderCompliance)
    │   └── timeline/
    │       ├── multiTrackTimeline.js
    │       └── multiTrackTimeline.css
    └── qc/
        ├── core/
        │   ├── unifyTechnicalMetadata.js  (pipeline metadata: 5 probes)
        │   ├── runHeavyQC.js              (10 checks ffmpeg em paralelo)
        │   └── runFullQC.js               (orquestra heavy + cinemateca + verdict)
        ├── checks/                        (10 arquivos: loudness, black, freeze, idet,
        │                                   signalstats, gop, silence, clipping, stutter, container)
        ├── cinemateca/
        │   ├── _common.js
        │   ├── matrizCinema.js
        │   └── matrizTV.js
        ├── verdict/
        │   ├── computeScore.js
        │   └── computeVerdict.js          (buildSummary → {verdict, score, total, ...})
        ├── parsers/
        │   └── ffmpegParsers.js           (13 parsers stdout ffmpeg)
        ├── presets/
        │   └── qcProfiles.js              (7 PROFILES + listProfiles() + getProfile())
        ├── probes/                        (ffprobe, mediainfo, mediaconch, movmetaedit, bwfmetaedit)
        ├── normalize/                     (normalizers para cada probe)
        ├── markers/                       (markerTypes, mergeMarkers, technicalMarkers)
        ├── policies/
        │   └── selectMediaConchPolicy.js
        └── reports/                       (← pasta criada em U-5-A)
            └── docx-writer.js             (zero-dep DOCX builder, ESM)
```

---

## Perfis QC (7 perfis em qcProfiles.js)

| key               | shortName        | cinemateca |
|-------------------|------------------|------------|
| streaming         | STREAMING        | —          |
| broadcast_pal     | BROADCAST PAL    | —          |
| broadcast_ntsc    | BROADCAST NTSC   | —          |
| youtube           | YOUTUBE          | —          |
| cinema            | CINEMA DCI       | —          |
| cinemateca_cinema | CINEMATECA CINEMA| ✅ tipo:cinema |
| cinemateca_tv     | CINEMATECA TV    | ✅ tipo:tv    |

---

## API dos módulos principais

### runFullQC({ filePath, profile, ffmpegPath?, ffprobePath?, signal? })
Retorna:
```js
{
  heavyChecks,       // array de 10 checks
  cinematecaChecks,  // array (vazio se profile.cinemateca !== true)
  allChecks,         // [...heavyChecks, ...cinematecaChecks]
  summary: { verdict, score, total, fails, crits, warns, passes, infos },
  meta: { filePath, profileKey, totalFrames, heavyCount, cinematecaCount, totalCount,
          cinematecaApplied, canceled? }
}
```
- verdict: `"APROVADO"` | `"CONDICIONAL"` | `"REJEITADO"` | `"CANCELADO"` | `"ERROR"`
- score: 0–100

### buildDocx(bodyParts) — src/qc/reports/docx-writer.js
```js
import { buildDocx, para, heading, table, emptyPara, pageBreak, esc }
  from "./src/qc/reports/docx-writer.js";

const buf = buildDocx([
  heading("Título", 1),
  para("Texto normal"),
  para([{ t: "Bold", bold: true }, { t: " normal" }]),
  table([ [{ text: "Chave", bold: true, shade: "E8F0FE" }, "Valor"] ]),
  emptyPara(),
  pageBreak(),
]);
// buf é um Buffer — gravar com fs.writeFileSync(path, buf)
```

---

## U-5-B — ficha-generator.js (próxima onda)

**Objetivo:** gerar o DOCX da Ficha Técnica de Depósito Legal da Cinemateca Brasileira.

**Entrada:** resultado de `runFullQC` (allChecks + meta + summary) + metadados do ffprobe.

**Saída:** Buffer `.docx` com estrutura:
1. Cabeçalho: ARGO QC + data + nome do arquivo
2. Tabela de identificação da obra (campos Cinemateca)
3. Tabela de especificações técnicas (codec, resolução, fps, áudio, bitdepth, container)
4. Tabela de checks QC (heavy 10 + cinemateca N) com pass/warn/fail
5. Veredito final + score + observações
6. Lembretes obrigatórios (formulários, suporte, laudo Ancine)

**Referência de checks Cinemateca:**
- `src/qc/cinemateca/matrizCinema.js` — evaluateMatrizCinema(meta, profile)
- `src/qc/cinemateca/matrizTV.js` — evaluateMatrizTV(meta, profile)
- `src/qc/cinemateca/_common.js` — helpers compartilhados

**Arquivo a criar:** `src/qc/reports/ficha-generator.js`
**Smoke:** adicionar seção em `smoke-reports.js` ou criar `smoke-ficha.js`

---

## Pastas de referência (NÃO modificar)

- `../PROPOSTA_UNIFICACAO_ARGO_QC.md` — documento mestre da unificação
- `../MediaConch/` — XMLs de políticas MediaConch (já usados via policies/)
- `../Netflix-v9.2-Baton-v8.2/` — specs Netflix
- `../dep_legal_cinematecabrasileira_oficial.pdf` — manual Cinemateca 2025
- `../LAUDOS/` — exemplos de laudos reais (referência de output)

> **Legados arquivados (U-6-A):** `_archive_qc_app_install/` e `_archive_v4_protos/`
> foram movidos para `~/Documents/Claude/Projects/_argo_migration_archives/` — migração encerrada.

---

## Como rodar

```bash
# Abrir o app
npm start

# Smoke completo Onda U-4 (lógico + E2E 7 perfis)
node smoke-e2e.js
node smoke-e2e.js /caminho/arquivo.mov

# Smoke reports (docx-writer)
node smoke-reports.js
node smoke-reports.js /tmp/teste.docx

# Smoke pipeline heavy+veredito
node smoke-verdict.js
node smoke-verdict.js /caminho/arquivo.mov [profile_key]
```
