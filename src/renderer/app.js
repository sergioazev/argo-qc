// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Renderer (Onda U-4-B)
//
//  Conecta a UI ao pipeline full QC (argoQC.full) + metadata (argoQC.unify).
//  Ambos rodam em paralelo via Promise.all para minimizar tempo de espera.
//
//  Novidades em U-4-B vs U-3/4-A:
//    - Dropdown de 9 perfis QC populado dinamicamente via argoQC.listProfiles()
//    - Barra de veredito (APROVADO / CONDICIONAL / REJEITADO) + score %
//    - Abas: Resumo (metadados) | Markers (timeline) | Compliance (checks QC)
//    - Botão cancelar (argoQC.cancel()) visível durante análise
// ═══════════════════════════════════════════════════════════════════

import { MultiTrackTimeline } from "./timeline/multiTrackTimeline.js";

// ── DOM refs ─────────────────────────────────────────────────────────
const player       = document.getElementById("player");
const canvas       = document.getElementById("timeline");
const dropzone     = document.getElementById("dropzone");
const summaryEl    = document.getElementById("summary");
const toolsEl      = document.getElementById("tools");
const markersEl    = document.getElementById("markers");
const complianceEl = document.getElementById("compliance");
const fileNameEl   = document.getElementById("fileName");
const statusEl     = document.getElementById("status");
const profileSel   = document.getElementById("qcProfile");
const btnCancel    = document.getElementById("btnCancel");
const verdictBar    = document.getElementById("verdictBar");
const verdictBadge  = document.getElementById("verdictBadge");
const verdictScore  = document.getElementById("verdictScore");
const progressWrap  = document.getElementById("progressWrap");
const progressFill  = document.getElementById("progressFill");
const progressLabel = document.getElementById("progressLabel");
const reportActions    = document.getElementById("reportActions");
const btnExportPdf     = document.getElementById("btnExportPdf");
const btnExportDocx    = document.getElementById("btnExportDocx");
const modalObraInfo    = document.getElementById("modalObraInfo");
const btnModalCancelar = document.getElementById("btnModalCancelar");
const btnModalExportar = document.getElementById("btnModalExportar");
const obraTitulo       = document.getElementById("obraTitulo");
const obraDiretor      = document.getElementById("obraDiretor");
const obraAno          = document.getElementById("obraAno");
const obraTipo         = document.getElementById("obraTipo");
const obraGenero       = document.getElementById("obraGenero");
const obraEmpresa      = document.getElementById("obraEmpresa");
const obraCnpj         = document.getElementById("obraCnpj");
const obraAncine       = document.getElementById("obraAncine");
const obraLei          = document.getElementById("obraLei");

// ── Transport controls ────────────────────────────────────────────────
const btnPlay        = document.getElementById("btnPlay");
const btnRewind      = document.getElementById("btnRewind");
const btnForward     = document.getElementById("btnForward");
const btnStart       = document.getElementById("btnStart");
const btnPrevMarker  = document.getElementById("btnPrevMarker");
const btnNextMarker  = document.getElementById("btnNextMarker");
const markerCounterEl = document.getElementById("markerCounter");
const timecodeEl     = document.getElementById("transportTc");

// ── Frame preview canvas (fallback para codecs não suportados pelo player) ───
const framePreview  = document.getElementById("framePreview");
const fPrevCtx      = framePreview.getContext("2d");

// ── Estado do player ─────────────────────────────────────────────────
// "video" = Chromium decodifica normalmente; "frame" = canvas via ffmpeg
let _playerMode    = "video";
let _knownDuration = 0;        // duração reportada pelo unify (fallback)
let _pendingFrame  = null;     // timestamp da última extração pedida

// Extrai frame em time via ffmpeg e desenha no framePreview canvas.
async function showFrame(time) {
  if (!_currentFilePath) return;
  const t = time;
  _pendingFrame = t;
  try {
    const buf = await window.argoQC.extractFrame({
      filePath: _currentFilePath, timeSeconds: t, width: 960, height: 540,
    });
    if (_pendingFrame !== t || !buf) return; // descartado (seek mais recente)
    const bitmap = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }));
    if (_pendingFrame !== t) { bitmap.close(); return; }
    fPrevCtx.clearRect(0, 0, 960, 540);
    fPrevCtx.drawImage(bitmap, 0, 0, 960, 540);
    bitmap.close();
  } catch { /* codec/erro — ignora */ }
}

function enterFrameMode() {
  if (_playerMode === "frame") return;
  _playerMode = "frame";
  framePreview.classList.add("active");
  showFrame(player.currentTime || 0);
}

// Player não conseguiu decodificar → entra em frame mode
player.addEventListener("error", () => { if (_currentFilePath) enterFrameMode(); });

// Player carregou metadados → verifica se há imagem real (H.264) ou não (ProRes/MXF)
player.addEventListener("loadeddata", () => {
  if (player.videoWidth > 0 && player.videoHeight > 0) {
    _playerMode = "video";
    framePreview.classList.remove("active");
  } else {
    enterFrameMode();
  }
});

// Qualquer seek → atualiza frame preview (frame mode) ou deixa o player tratar (video mode)
player.addEventListener("seeked", () => {
  if (_playerMode === "frame") showFrame(player.currentTime || 0);
});

function updatePlayBtn() {
  btnPlay.textContent = player.paused ? "▶" : "⏸";
}

function tcDisplay() {
  const cur = player.currentTime || 0;
  const tot = (player.duration && Number.isFinite(player.duration))
    ? player.duration
    : _knownDuration;
  timecodeEl.textContent = `${formatTime(cur)}  /  ${tot > 0 ? formatTime(tot) : "--:--"}`;
}

btnStart.addEventListener("click",   () => { player.currentTime = 0; });
btnRewind.addEventListener("click",  () => { player.currentTime = Math.max(0, player.currentTime - 5); });
btnForward.addEventListener("click", () => {
  const max = (player.duration && Number.isFinite(player.duration)) ? player.duration : _knownDuration;
  player.currentTime = Math.min(max || 0, player.currentTime + 5);
});
btnPlay.addEventListener("click", () => {
  if (_playerMode === "frame") return; // frame mode não suporta play contínuo
  player.paused ? player.play() : player.pause();
});

player.addEventListener("play",  updatePlayBtn);
player.addEventListener("pause", updatePlayBtn);
player.addEventListener("ended", updatePlayBtn);
player.addEventListener("timeupdate", tcDisplay);

// ── Navegação de markers ──────────────────────────────────────────────
let _allMarkers      = [];  // todos os markers (sorted por time) após análise
let _currentMarkerIdx = -1;

function updateMarkerCounter() {
  if (_allMarkers.length === 0) { markerCounterEl.textContent = ""; return; }
  const n = _currentMarkerIdx >= 0 ? String(_currentMarkerIdx + 1) : "—";
  markerCounterEl.textContent = `${n}/${_allMarkers.length}`;
}

function navigateToMarker(idx) {
  if (_allMarkers.length === 0) return;
  _currentMarkerIdx = Math.max(0, Math.min(_allMarkers.length - 1, idx));
  const t = _allMarkers[_currentMarkerIdx].time || 0;
  player.currentTime = t;
  // seeked event trata showFrame em frame mode
  updateMarkerCounter();
}

btnPrevMarker.addEventListener("click", () =>
  navigateToMarker(_currentMarkerIdx < 0 ? _allMarkers.length - 1 : _currentMarkerIdx - 1));
btnNextMarker.addEventListener("click", () =>
  navigateToMarker(_currentMarkerIdx < 0 ? 0 : _currentMarkerIdx + 1));

// ── Thumbnail tooltip ─────────────────────────────────────────────────
const markerTooltip = document.getElementById("markerTooltip");
const thumbCanvas  = document.getElementById("thumbCanvas");
const thumbCtx     = thumbCanvas.getContext("2d");
const tooltipSev   = document.getElementById("tooltipSev");
const tooltipTc    = document.getElementById("tooltipTc");
const tooltipMsg   = document.getElementById("tooltipMsg");

const SEV_COLOR = { fail: "#ff3b3b", warning: "#ffcc33", info: "#5ac8fa" };

function fmtTC(sec) {
  if (!Number.isFinite(sec)) return "--:--";
  const h  = Math.floor(sec / 3600);
  const m  = Math.floor((sec % 3600) / 60);
  const s  = Math.floor(sec % 60);
  const f  = Math.round((sec % 1) * 25); // assume 25fps para exibição
  return h
    ? `${h}:${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}:${String(f).padStart(2,"0")}`
    : `${String(m).padStart(2,"0")}:${String(s).padStart(2,"0")}:${String(f).padStart(2,"0")}`;
}

function positionTooltip(clientX, clientY) {
  const TW = 200, TH = 148; // width + estimated height (113 canvas + 35 info)
  let left = clientX - TW / 2;
  let top  = clientY - TH - 18; // aparecer acima do cursor
  if (top  < 6)                      top  = clientY + 18;
  if (left < 6)                      left = 6;
  if (left + TW > window.innerWidth - 6) left = window.innerWidth - TW - 6;
  markerTooltip.style.left = `${left}px`;
  markerTooltip.style.top  = `${top}px`;
}

// Desenha frame via ffmpeg IPC no thumbCanvas (funciona para ProRes, MXF, DNxHD…)
let _tooltipReqId = 0; // evita race condition em hovers rápidos

async function drawTooltipFrame(filePath, timeSeconds, reqId) {
  if (!filePath || !window.argoQC?.extractFrame) return;
  try {
    const buf = await window.argoQC.extractFrame({ filePath, timeSeconds, width: 200, height: 113 });
    if (_tooltipReqId !== reqId || !buf) return; // descartado (hover mudou)
    const bitmap = await createImageBitmap(new Blob([buf], { type: "image/jpeg" }));
    if (_tooltipReqId !== reqId) { bitmap.close(); return; }
    thumbCtx.clearRect(0, 0, 200, 113);
    thumbCtx.drawImage(bitmap, 0, 0, 200, 113);
    bitmap.close();
  } catch { /* frame não disponível */ }
}

// Callbacks ligados ao MultiTrackTimeline
const timeline = new MultiTrackTimeline({ canvas, player });

let _currentFilePath = null; // rastreia o arquivo carregado no momento

timeline.onMarkerHover = ({ marker, clientX, clientY }) => {
  const reqId = ++_tooltipReqId;

  // Fundo preto enquanto o frame carrega
  thumbCtx.fillStyle = "#000";
  thumbCtx.fillRect(0, 0, 200, 113);

  // Extrai frame via ffmpeg (suporta qualquer codec)
  if (_currentFilePath) {
    drawTooltipFrame(_currentFilePath, marker.time || 0, reqId);
  }

  // Preenche info
  tooltipSev.style.background = SEV_COLOR[marker.severity] ?? "#888";
  tooltipTc.textContent       = fmtTC(marker.time || 0);
  tooltipMsg.textContent      = marker.message || marker.subtype || "—";

  positionTooltip(clientX, clientY);
  markerTooltip.classList.remove("hidden");
};

timeline.onMarkerLeave = () => {
  _tooltipReqId++;  // invalida requests pendentes
  markerTooltip.classList.add("hidden");
};

let lastAnalysis   = null;
let _thumbAbort    = false; // cancela geração ao trocar de arquivo

// ── Extração de thumbnails para o V1 da timeline via ffmpeg IPC ───────
// Usa qc:extractFrame (ffmpeg → JPEG) — funciona com qualquer codec
// (ProRes, DNxHD, MXF, H.264, HEVC…). Extrai COUNT frames em série,
// atualizando a timeline progressivamente conforme ficam prontos.
async function generateThumbnails(filePath, duration) {
  const COUNT   = 20;   // nº de frames (~1 a cada 70px em 1400px canvas)
  const THUMB_W = 80, THUMB_H = 45;

  const thumbs = [];

  for (let i = 0; i < COUNT; i++) {
    if (_thumbAbort) break;

    const t = COUNT === 1 ? 0 : (i / (COUNT - 1)) * duration;

    try {
      const buf = await window.argoQC.extractFrame({
        filePath, timeSeconds: t, width: THUMB_W, height: THUMB_H,
      });
      if (_thumbAbort) break;
      if (!buf) continue;

      // buf é um ArrayBuffer vindo do IPC — converte para Blob → ImageBitmap
      const blob   = new Blob([buf], { type: "image/jpeg" });
      const bitmap = await createImageBitmap(blob);
      thumbs.push({ time: t, bitmap });
      timeline.setThumbnails([...thumbs]); // atualiza progressivamente
    } catch { /* frame indisponível — continua */ }
  }
}

// ── Init: popular dropdown com os perfis do main ──────────────────────
(async function init() {
  try {
    const profiles = await window.argoQC.listProfiles();
    profileSel.innerHTML = profiles
      .map(p => `<option value="${p.key}">${p.name}${p.cinemateca ? " ★" : ""}</option>`)
      .join("");
  } catch {
    // Fora do Electron (ex: dev sem main): mantém o <option> padrão hardcoded no HTML
  }
})();

// ── Helpers ───────────────────────────────────────────────────────────
function setStatus(text, cls = "idle") {
  statusEl.textContent = text;
  statusEl.className = `status ${cls}`;
}

function verdictCls(v) {
  if (v === "APROVADO")    return "pass";
  if (v === "CONDICIONAL") return "warn";
  if (v === "REJEITADO")   return "fail";
  return "idle";
}

function escapeHtml(s) {
  return String(s).replace(/[<>&"]/g,
    c => ({ "<": "&lt;", ">": "&gt;", "&": "&amp;", '"': "&quot;" }[c]));
}

function formatTime(s) {
  if (!s && s !== 0) return "—";
  const total = Number(s);
  if (Number.isNaN(total)) return "—";
  const h  = Math.floor(total / 3600);
  const m  = Math.floor((total % 3600) / 60);
  const ss = (total % 60).toFixed(2);
  return h
    ? `${h}:${String(m).padStart(2, "0")}:${ss.padStart(5, "0")}`
    : `${m}:${ss.padStart(5, "0")}`;
}

// ── Render: Resumo (metadados do unify pipeline) ──────────────────────
function renderSummary(summary) {
  const v = summary.video  || {};
  const m = summary.markers || { total: 0, fail: 0, warning: 0 };
  const rows = [
    ["Arquivo",         summary.file],
    ["Status",          summary.status],
    ["Duração",         summary.duration ? formatTime(summary.duration) : "—"],
    ["Vídeo",           v.codec           || "—"],
    ["Profile",         v.profile         || "—"],
    ["Resolução",       v.resolution      || "—"],
    ["Frame rate",      v.frameRate       ?? "—"],
    ["Bit depth",       v.bitDepth        ?? "—"],
    ["Color primaries", v.colorPrimaries  || "—"],
    ["Pistas de áudio", summary.audioTracks ?? 0],
    ["Markers",         `${m.total} (fail ${m.fail}, warn ${m.warning})`],
  ];
  summaryEl.innerHTML = rows
    .map(([k, val]) =>
      `<div class="row">
         <span class="k">${k}</span>
         <span class="v">${escapeHtml(String(val ?? "—"))}</span>
       </div>`)
    .join("");
}

// ── Render: Ferramentas (chips ok/skipped/error) ──────────────────────
function renderTools(tools = {}) {
  toolsEl.innerHTML = Object.entries(tools)
    .map(([name, st]) => {
      const cls = st === "ok" ? "ok" : st === "skipped" ? "skip" : "err";
      return `<span class="chip ${cls}" title="${name}: ${st}">${name}: ${st}</span>`;
    })
    .join("");
}

// ── Render: Markers (lista clicável — seek no player) ─────────────────
function renderMarkers(markers = []) {
  if (!markers.length) {
    markersEl.innerHTML = `<div class="empty">Sem markers.</div>`;
    return;
  }
  markersEl.innerHTML = markers
    .map(mk => {
      const sev = mk.severity || "info";
      return `<div class="marker ${sev}" data-time="${mk.time || 0}">
        <span class="sev">${sev.toUpperCase()}</span>
        <span class="msg">${escapeHtml(mk.message || "")}</span>
        <span class="meta">${escapeHtml(mk.source || "")} / ${escapeHtml(mk.subtype || "")}</span>
      </div>`;
    })
    .join("");

  markersEl.querySelectorAll(".marker").forEach(el => {
    el.addEventListener("click", () => {
      const t = Number(el.dataset.time);
      if (Number.isNaN(t) || !Number.isFinite(t)) return;
      player.currentTime = t;
      // Sincroniza índice de navegação com o marker clicado
      const idx = _allMarkers.findIndex(m => Math.abs((m.time || 0) - t) < 0.1);
      if (idx >= 0) { _currentMarkerIdx = idx; updateMarkerCounter(); }
      // Em frame mode, seeked nem sempre dispara ao definir currentTime manualmente
      if (_playerMode === "frame") showFrame(t);
    });
  });
}

// ── Render: Veredito + Score ──────────────────────────────────────────
function renderVerdict(summary) {
  if (!summary) return;
  const v   = summary.verdict || "—";
  const cls = v === "APROVADO"    ? "aprovado"
            : v === "CONDICIONAL" ? "condicional"
            : v === "REJEITADO"   ? "rejeitado"
            : v === "CANCELADO"   ? "cancelado" : "";

  verdictBadge.textContent   = v;
  verdictBadge.className     = `verdict-badge ${cls}`;
  verdictScore.textContent   = `${summary.score ?? 0}%`;
  verdictBar.classList.remove("hidden");
}

// ── Render: Compliance (lista de todos os checks QC) ──────────────────
function renderCompliance(allChecks = [], meta = {}) {
  if (!allChecks.length) {
    complianceEl.innerHTML = `<div class="empty">Sem checks disponíveis.</div>`;
    return;
  }

  const heavyCount = meta.heavyCount || 0;
  const heavy      = allChecks.slice(0, heavyCount);
  const cinemateca = allChecks.slice(heavyCount);

  const iconFor = r =>
    r === "pass" ? "✓" : r === "warn" ? "!" : r === "fail" ? "✗" : "·";

  const rowHtml = c => {
    const r      = c.result   || "info";
    const isCrit = c.severity === "critical" && r === "fail";
    const label  = isCrit ? "FAIL ★" : r.toUpperCase();
    return `<div class="check-row ${r}">
      <span class="check-icon">${iconFor(r)}</span>
      <span class="check-name">${escapeHtml(c.name || c.id || "—")}</span>
      <span class="check-badge ${r}${isCrit ? " critical" : ""}">${label}</span>
    </div>`;
  };

  let html = `<div class="compliance-group">Heavy QC (${heavy.length})</div>`;
  html += heavy.map(rowHtml).join("");

  if (cinemateca.length) {
    html += `<div class="compliance-group">Cinemateca (${cinemateca.length})</div>`;
    html += cinemateca.map(rowHtml).join("");
  }

  complianceEl.innerHTML = html;
}

// ── Tabs ──────────────────────────────────────────────────────────────
document.querySelectorAll(".tab").forEach(btn => {
  btn.addEventListener("click", () => {
    document.querySelectorAll(".tab").forEach(b => b.classList.remove("active"));
    document.querySelectorAll(".tab-panel").forEach(p => p.classList.add("hidden"));
    btn.classList.add("active");
    document.getElementById(`tab-${btn.dataset.tab}`).classList.remove("hidden");
  });
});

// ── Cancelar análise ──────────────────────────────────────────────────
btnCancel.addEventListener("click", async () => {
  await window.argoQC.cancel();
  btnCancel.classList.add("hidden");
  window.argoQC.offProgress();
  progressWrap.classList.add("hidden");
  setStatus("CANCELADO", "idle");
});

// ── Markers de QC: converte allChecks em markers posicionados por timestamp ──
//
// Hierarquia de severidade (refletida na timeline):
//   fail    → erro crítico  (freeze, silence > limite, clipping, black > limite)
//   warning → alerta        (silence ≤ limite, black ≤ limite, loudness fora, brng)
//   info    → aviso leve    (outros checks com resultado warn/fail sem timestamp)
//
function heavyChecksToMarkers(allChecks = []) {
  const out = [];
  let uid = 0;
  const mk = (time, type, subtype, severity, message) => ({
    id: `qc_${uid++}`, time, type, subtype, severity, message, source: "ffmpeg"
  });

  for (const check of allChecks) {
    // ── Checks com eventos timed ───────────────────────────────────────
    if (check.id === "black" && check.events?.length) {
      for (const e of check.events) {
        out.push(mk(
          e.start,
          "video",
          "black_frame",
          e.isCritical ? "fail" : "warning",
          `Black ${e.dur.toFixed(2)}s`
        ));
      }
      continue;
    }

    if (check.id === "freeze" && check.events?.length) {
      for (const e of check.events) {
        out.push(mk(e.start, "video", "freeze", "fail", `Freeze ${e.dur.toFixed(1)}s`));
      }
      continue;
    }

    if (check.id === "silence" && check.events?.length) {
      for (const e of check.events) {
        out.push(mk(
          e.start,
          "audio",
          "silence",
          e.isCritical ? "fail" : "warning",
          `Silêncio ${e.dur.toFixed(2)}s`
        ));
      }
      continue;
    }

    // ── Checks de arquivo (sem timestamp) — marker em t=0 se resultado ruim ──
    if (check.result === "fail" || check.result === "warn") {
      const isFileFail = check.result === "fail" && check.severity === "critical";
      let type = "audio", subtype = check.id, sev = isFileFail ? "fail" : "warning";

      if (check.id === "clip")      { type = "audio"; sev = "fail"; }
      else if (check.id === "loudness") { type = "audio"; sev = check.result === "fail" ? "warning" : "info"; }
      else if (check.id === "brng") { type = "video"; sev = check.result === "fail" ? "warning" : "info"; }
      else if (check.id === "gop")  { type = "video"; sev = "warning"; }
      else if (check.id === "container") { type = "container"; }
      else continue; // checks com events tratados acima ou sem relevância para timeline

      out.push(mk(0, type, subtype, sev, check.name + (check.detail ? `: ${check.detail}` : "")));
    }
  }

  return out.sort((a, b) => a.time - b.time);
}

// ── Modal obraInfo ────────────────────────────────────────────
let pendingExportKind = null;

function openObraModal(kind) {
  pendingExportKind = kind;
  modalObraInfo.classList.remove("hidden");
  obraTitulo.focus();
}

function closeObraModal() {
  modalObraInfo.classList.add("hidden");
  pendingExportKind = null;
}

function collectObraInfo() {
  const trim = el => el.value.trim() || undefined;
  return {
    titulo:      trim(obraTitulo),
    diretor:     trim(obraDiretor),
    anoProducao: trim(obraAno),
    tipo:        trim(obraTipo),
    genero:      trim(obraGenero),
    empresa:     trim(obraEmpresa),
    cnpj:        trim(obraCnpj),
    ancine:      trim(obraAncine),
    lei:         trim(obraLei),
  };
}

btnModalCancelar.addEventListener("click", closeObraModal);
modalObraInfo.addEventListener("click", e => { if (e.target === modalObraInfo) closeObraModal(); });

btnModalExportar.addEventListener("click", async () => {
  if (!lastAnalysis || !pendingExportKind) return;
  const kind = pendingExportKind;
  const obraInfo = collectObraInfo();
  closeObraModal();
  await exportReport(kind, obraInfo);
});

async function exportReport(kind, obraInfo) {
  if (!lastAnalysis) return;
  setStatus("EXPORTANDO…", "idle");
  const result = await window.argoQC.exportReport({ kind, obraInfo, ...lastAnalysis });
  if (result?.error) {
    setStatus("ERROR", "fail");
    summaryEl.innerHTML = `<div class="error">${escapeHtml(result.error)}</div>`;
    return;
  }
  setStatus(result?.canceled ? lastAnalysis.verdict : "EXPORTADO", result?.canceled ? verdictCls(lastAnalysis.verdict) : "pass");
}

btnExportPdf.addEventListener("click",  () => openObraModal("laudo"));
btnExportDocx.addEventListener("click", () => openObraModal("ficha"));

// ── Progresso ─────────────────────────────────────────────────────────
function updateProgress({ stage, done, total }) {
  let pct = 0;
  let label = "";
  switch (stage) {
    case "start":      pct = 2;                                        label = "Iniciando…";            break;
    case "heavy":      pct = Math.round(5 + (done / total) * 75);     label = `Heavy QC ${done}/${total}`; break;
    case "cinemateca": pct = 85;                                       label = "Cinemateca Brasileira…"; break;
    case "verdict":    pct = 95;                                       label = "Calculando veredito…";  break;
  }
  progressFill.style.width   = `${pct}%`;
  progressLabel.textContent  = label;
}

// ── analyzeFile: pipeline principal ───────────────────────────────────
async function analyzeFile(file) {
  const filePath = file.path || window.argoQC.getPathForFile?.(file);
  if (!filePath) {
    setStatus("ERROR", "fail");
    summaryEl.innerHTML = `<div class="error">Não foi possível obter o caminho do arquivo.<br>Drag&amp;drop requer o path real do disco.</div>`;
    return;
  }

  const profileKey = profileSel.value || "streaming";

  // Preparar UI para análise
  fileNameEl.textContent = file.name;
  setStatus("ANALISANDO…", "idle");

  // Cancela extração de thumbnails do arquivo anterior e reseta estado
  _thumbAbort = true;
  _currentFilePath = filePath;
  _playerMode = "video";
  _knownDuration = 0;
  _allMarkers = [];
  _currentMarkerIdx = -1;
  _pendingFrame = null;
  framePreview.classList.remove("active");
  updateMarkerCounter();
  timeline.clearThumbnails();

  // argofile:// serve o arquivo local via protocolo privado Electron
  // com suporte a range-requests (seek). Codifica por segmento para preservar
  // as barras do path. Para ProRes/MXF/DNxHD (não decodificados pelo Chromium),
  // o player dispara "error" e entra em frame mode via ffmpeg IPC.
  const _argoUrl = "argofile://" + filePath.split("/").map(encodeURIComponent).join("/");
  player.src = _argoUrl;

  // Inicia extração de thumbnails via ffmpeg IPC (suporta qualquer codec)
  _thumbAbort = false;
  (async () => {
    // Tenta obter duração do player; se não disponível em 2s, busca do unify
    const dur = await new Promise(resolve => {
      if (player.duration && Number.isFinite(player.duration) && player.duration > 0) {
        return resolve(player.duration);
      }
      const onMeta = () => resolve(player.duration || 0);
      player.addEventListener("loadedmetadata", onMeta, { once: true });
      setTimeout(() => { player.removeEventListener("loadedmetadata", onMeta); resolve(0); }, 2000);
    });
    // Duração conhecida → começa thumbnails imediatamente
    // Duração zero → thumbnails serão iniciados após unify retornar (ver abaixo)
    if (dur > 0) generateThumbnails(filePath, dur);
  })();
  verdictBar.classList.add("hidden");
  btnCancel.classList.remove("hidden");
  reportActions.classList.add("hidden");
  lastAnalysis = null;
  progressFill.style.width  = "2%";
  progressLabel.textContent = "Iniciando…";
  progressWrap.classList.remove("hidden");
  window.argoQC.onProgress(updateProgress);
  toolsEl.innerHTML          = "";
  summaryEl.innerHTML        = `<div class="empty">Analisando…</div>`;
  markersEl.innerHTML        = `<div class="empty">Analisando…</div>`;
  complianceEl.innerHTML     = `<div class="empty">Analisando…</div>`;

  try {
    // Rodar metadata (unify) e QC pesado (full) em paralelo
    const [unifyResult, qcResult] = await Promise.all([
      window.argoQC.unify({ filePath, preset: profileKey }),
      window.argoQC.full({ filePath, profileKey }),
    ]);

    btnCancel.classList.add("hidden");
    window.argoQC.offProgress();
    progressFill.style.width  = "100%";
    progressLabel.textContent = "Concluído";
    setTimeout(() => progressWrap.classList.add("hidden"), 800);

    // Registra duração do unify (fallback para ProRes/MXF onde Chromium não lê metadata)
    const unifyDur = unifyResult.summary?.duration;
    if (unifyDur && Number.isFinite(unifyDur) && unifyDur > 0) {
      _knownDuration = unifyDur;
      tcDisplay(); // atualiza timecode com duração real
    }

    // Inicia thumbnails com a duração do unify se o player não a reportou
    if (!_thumbAbort) {
      if (_knownDuration > 0) {
        const playerDur = player.duration;
        if (!(playerDur && Number.isFinite(playerDur) && playerDur > 0)) {
          generateThumbnails(filePath, _knownDuration);
        }
      }
    }

    // Em frame mode sem frame carregado ainda → mostra frame inicial
    if (_playerMode === "frame" && _pendingFrame === null) {
      showFrame(0);
    }

    // Aba Resumo
    renderSummary(unifyResult.summary);
    renderTools(unifyResult.summary.tools);

    // Aba Markers
    renderMarkers(unifyResult.markers);

    // Barra de veredito
    renderVerdict(qcResult.summary);

    // Aba Compliance
    renderCompliance(qcResult.allChecks, qcResult.meta);

    // Combina markers do unify (metadados de arquivo) + markers de QC (eventos timed)
    const qcMarkers   = heavyChecksToMarkers(qcResult.allChecks);
    const allMarkers  = [...(unifyResult.markers || []), ...qcMarkers]
      .sort((a, b) => (a.time || 0) - (b.time || 0));

    _allMarkers = allMarkers;
    _currentMarkerIdx = -1;
    updateMarkerCounter();

    timeline.setData({
      duration: unifyResult.summary.duration || 300,
      markers:  allMarkers,
    });

    // Status geral na topbar = veredito QC
    setStatus(qcResult.summary.verdict, verdictCls(qcResult.summary.verdict));
    lastAnalysis = {
      filePath,
      profileKey,
      result: qcResult,
      verdict: qcResult.summary.verdict,
    };
    reportActions.classList.remove("hidden");

  } catch (err) {
    btnCancel.classList.add("hidden");
    window.argoQC.offProgress();
    progressWrap.classList.add("hidden");
    setStatus("ERROR", "fail");
    summaryEl.innerHTML    = `<div class="error">${escapeHtml(String(err?.message || err))}</div>`;
    toolsEl.innerHTML      = "";
    markersEl.innerHTML    = `<div class="empty">Sem markers.</div>`;
    complianceEl.innerHTML = `<div class="empty">Erro na análise.</div>`;
    reportActions.classList.add("hidden");
    lastAnalysis = null;
  }
}

// ── Drag & Drop ───────────────────────────────────────────────────────
["dragenter", "dragover"].forEach(evt => {
  dropzone.addEventListener(evt, e => {
    e.preventDefault();
    dropzone.classList.add("active");
  });
});

["dragleave", "drop"].forEach(evt => {
  dropzone.addEventListener(evt, e => {
    e.preventDefault();
    dropzone.classList.remove("active");
  });
});

dropzone.addEventListener("drop", e => {
  const file = e.dataTransfer.files?.[0];
  if (file) analyzeFile(file);
});

document.body.addEventListener("drop", e => {
  e.preventDefault();
  const file = e.dataTransfer.files?.[0];
  if (file) analyzeFile(file);
});

document.body.addEventListener("dragover", e => e.preventDefault());
