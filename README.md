---
domain: unclassified
date: 2026-05-24
status: work-in-progress
---
# ARGO QC

Aplicativo Electron/macOS para **Quality Control audiovisual profissional, read-only**, orientado por timeline.

> O app não corrige arquivos, não altera metadados, não normaliza áudio.  
> Apenas **analisa, pontua, visualiza e relata**.

---

## Pré-requisitos

```bash
brew install ffmpeg mediainfo mediaconch movmetaedit bwfmetaedit
```

Apenas o `ffprobe` é obrigatório. As demais ferramentas são opcionais — se ausentes, seus checks aparecem como `error/skipped` mas o app continua funcionando.

Para exportar DOCX → PDF no smoke de exportação:

```bash
brew install --cask libreoffice
```

---

## Rodar

```bash
cd argo-qc
npm install
npm start
```

Arraste um arquivo audiovisual (`.mov`, `.mxf`, `.mp4`, `.mkv`, `.wav`, `.mxf`) no dropzone. O resultado aparece em três abas:

- **Resumo** — veredito, score, codec, resolução, fps, bit depth, loudness, duração
- **Markers** — lista clicável; cada clique posiciona o player no timestamp
- **Compliance** — checklist por perfil QC com pass/warn/fail/info por item

---

## CLI

```bash
# Listar perfis QC disponíveis
node cli.js --list-templates

# Ajuda
node cli.js --help
```

---

## Perfis QC

| Key | Nome | Cinemateca |
|-----|------|------------|
| `streaming` | Streaming (Netflix / Prime / Disney+) | — |
| `broadcast_pal` | Broadcast PAL — Brasil / Europa (25fps) | — |
| `broadcast_ntsc` | Broadcast NTSC — EUA / Japão (29.97fps) | — |
| `youtube` | YouTube / Plataformas Web | — |
| `cinema` | Cinema DCI / Festival / IMF | — |
| `cinemateca_cinema` | Cinemateca Brasileira — Matriz Cinema (DCI) | ★ |
| `cinemateca_tv` | Cinemateca Brasileira — Matriz TV / Outras Telas | ★ |

★ = perfil com checklist de Depósito Legal (Manual Cinemateca 2025).

---

## Smokes

Todos os smokes rodam sem abrir o Electron e sem arquivos reais de mídia.

```bash
# Pipeline de metadados (legado — referência)
node smoke.js

# 10 heavy checks em paralelo
node smoke-heavy.js

# Pipeline integrado heavy + cinemateca + veredito
node smoke-verdict.js

# Smoke oficial Onda U-4: 55 checks lógicos + 21 E2E (7 perfis)
node smoke-e2e.js

# docx-writer.js (builder DOCX zero-dep)
node smoke-reports.js
node smoke-reports.js /tmp/teste.docx        # E2E: grava arquivo real

# ficha-generator.js (Ficha Técnica Cinemateca)
node smoke-ficha.js
node smoke-ficha.js /tmp/ficha_cinema.docx /tmp/ficha_tv.docx

# pdf-writer.js (laudo PDF 1 página)
node smoke-pdf.js
node smoke-pdf.js /tmp/tv.pdf /tmp/cinema.pdf /tmp/aprovado.pdf

# Pipeline de exportação: DOCX + textutil -info + LibreOffice (se instalado)
node smoke-export.js
node smoke-export.js /outro/diretorio
```

---

## Exportação de relatórios

### Ficha Técnica DOCX (Cinemateca)

```js
import { generateFicha } from './src/qc/reports/ficha-generator.js';
import { writeFileSync }  from 'node:fs';

const buf = generateFicha({
  result,      // saída de runFullQC
  metadata,    // ffprobe RAW { format, video, audio[] }
  profile,     // PROFILES.cinemateca_tv ou cinemateca_cinema
  obraInfo: {  // todos opcionais
    titulo: 'Nome do Filme', diretor: 'Nome do Diretor',
    anoProducao: '2025', tipo: 'Longa-metragem', genero: 'Documentário',
    empresa: 'Produtora Ltda', cnpj: '00.000.000/0001-00',
    ancine: '12345', lei: 'FSA / BRDE',
  },
});
writeFileSync('ficha.docx', buf);
```

### Laudo PDF (1 página)

```js
import { buildLaudo }   from './src/qc/reports/pdf-writer.js';
import { writeFileSync } from 'node:fs';

const buf = buildLaudo({ result, metadata, profile, obraInfo });
writeFileSync('laudo.pdf', buf);
```

---

## Arquitetura

```
argo-qc/
├── package.json                  (type: module — ESM puro)
├── cli.js                        (CLI: --list-templates, --help)
├── smoke*.js                     (smokes por onda — rodam sem Electron)
├── policies/                     (XMLs MediaConch)
└── src/
    ├── main/
    │   ├── main.js               (Electron main + IPC handlers)
    │   └── preload.js            (window.argoQC: unify, full, cancel, listProfiles)
    ├── renderer/
    │   ├── index.html            (UI: dropzone, perfil, verdictBar, abas)
    │   ├── app.js                (Promise.all unify+full, tabs, renderCompliance)
    │   └── timeline/             (multiTrackTimeline canvas)
    └── qc/
        ├── core/
        │   ├── unifyTechnicalMetadata.js  (5 probes em paralelo)
        │   ├── runHeavyQC.js              (10 checks ffmpeg em paralelo)
        │   └── runFullQC.js               (heavy + cinemateca + veredito)
        ├── checks/               (loudness, black, freeze, idet, signalstats,
        │                          gop, silence, clipping, stutter, container)
        ├── cinemateca/
        │   ├── _common.js        (helpers compartilhados)
        │   ├── matrizCinema.js   (checklist DCI / Depósito Legal cinema)
        │   └── matrizTV.js       (checklist MKV/FFV1 / Depósito Legal TV)
        ├── verdict/
        │   ├── computeScore.js
        │   └── computeVerdict.js (APROVADO / CONDICIONAL / REJEITADO)
        ├── parsers/
        │   └── ffmpegParsers.js  (13 parsers stdout ffmpeg)
        ├── presets/
        │   └── qcProfiles.js     (7 perfis + listProfiles() + getProfile())
        ├── probes/               (ffprobe, mediainfo, mediaconch, movmetaedit, bwfmetaedit)
        ├── normalize/            (normalizers por probe)
        ├── markers/              (markerTypes, mergeMarkers, technicalMarkers)
        ├── policies/             (selectMediaConchPolicy)
        └── reports/
            ├── docx-writer.js    (builder DOCX zero-dep: buildDocx, para, heading, table…)
            ├── ficha-generator.js(Ficha Técnica Cinemateca → Buffer .docx)
            └── pdf-writer.js     (Laudo QC 1 página → Buffer .pdf)
```

---

## API principal

### `runFullQC({ filePath, profile, ffmpegPath?, ffprobePath?, signal? })`

```js
// Retorna:
{
  heavyChecks,       // array — 10 checks heavy (ffmpeg)
  cinematecaChecks,  // array — checks Cinemateca (vazio se profile.cinemateca !== true)
  allChecks,         // [...heavyChecks, ...cinematecaChecks]
  summary: {
    verdict,  // "APROVADO" | "CONDICIONAL" | "REJEITADO" | "CANCELADO" | "ERROR"
    score,    // 0–100
    total, fails, crits, warns, passes, infos,
  },
  meta: {
    filePath, profileKey, totalFrames,
    heavyCount, cinematecaCount, totalCount,
    cinematecaApplied, canceled?,
  },
}
```

### `buildDocx(bodyParts)` — `src/qc/reports/docx-writer.js`

```js
import { buildDocx, para, heading, table, emptyPara, pageBreak, esc }
  from './src/qc/reports/docx-writer.js';

const buf = buildDocx([
  heading('Título', 1),
  para('Texto normal'),
  para([{ t: 'Bold', bold: true }, { t: ' normal' }]),
  table([[{ text: 'Chave', bold: true, shade: 'E8F0FE' }, 'Valor']]),
  emptyPara(),
  pageBreak(),
]);
// buf é um Buffer — gravar com fs.writeFileSync(path, buf)
```

---

## Vereditos

| Veredito | Condição |
|----------|----------|
| `APROVADO` | Todos os checks passam — zero warns e fails |
| `CONDICIONAL` | Há warns ou fails não-críticos — entrega aceita com ressalvas |
| `REJEITADO` | Pelo menos um fail com `severity: "critical"` |
| `CANCELADO` | Pipeline abortado via AbortSignal |

---

## Depósito Legal — Cinemateca Brasileira

Os perfis `cinemateca_cinema` e `cinemateca_tv` aplicam o checklist do  
**Manual para Depósito Legal de Obras Audiovisuais (2025)**, incluindo:

- Validação de codec, container, resolução, fps, bit depth, sample rate
- Verificação de conformidade áudio (PCM/FLAC, 24 bits, 48/96 kHz)
- Lembretes de formulários, suporte físico, nomenclatura e laudo Ancine

A **Ficha Técnica DOCX** gerada por `ficha-generator.js` contém todos os  
campos exigidos pela Cinemateca para o Depósito Legal.
