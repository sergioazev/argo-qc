import { app, BrowserWindow, dialog, ipcMain, protocol, net } from "electron";
import { spawn as spawnProc } from "node:child_process";

// argofile:// — protocolo privado para servir arquivos locais ao renderer sem
// restrições de codec ou origem. Deve ser registrado ANTES de app.ready.
protocol.registerSchemesAsPrivileged([{
  scheme: "argofile",
  privileges: { secure: true, stream: true, supportFetchAPI: true, bypassCSP: true },
}]);

// Electron .app não herda o PATH do shell — Homebrew fica invisível.
// Injeta os diretórios padrão antes de qualquer spawn.
if (process.platform === "darwin") {
  const brewDirs = ["/opt/homebrew/bin", "/opt/homebrew/sbin", "/usr/local/bin"];
  const cur = process.env.PATH || "";
  process.env.PATH = [...brewDirs.filter(d => !cur.split(":").includes(d)), cur].join(":");
}
import path from "node:path";
import { fileURLToPath } from "node:url";
import { writeFile } from "node:fs/promises";

import { unifyTechnicalMetadata } from "../qc/core/unifyTechnicalMetadata.js";
import { rawMetadataFromFFProbe, runFullQC } from "../qc/core/runFullQC.js";
import { runFFProbe }             from "../qc/probes/ffprobe.js";
import { PROFILES }               from "../qc/presets/qcProfiles.js";
import { generateFicha }          from "../qc/reports/ficha-generator.js";
import { buildLaudo }             from "../qc/reports/pdf-writer.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const root       = path.resolve(__dirname, "../..");

// ─── job tracker ────────────────────────────────────────────
// Mantém referência ao job ativo para permitir cancelamento.
// Cada full-QC cria um AbortController; cancel() aborta e descarta resultado.
let activeJob = null;  // { id, ac: AbortController, started }

function startNewJob() {
  cancelActiveJob();  // garante 1 só por vez
  const id = `job_${Date.now()}_${Math.random().toString(36).slice(2,8)}`;
  const ac = new AbortController();
  activeJob = { id, ac, started: Date.now() };
  return activeJob;
}

function cancelActiveJob() {
  if (activeJob) {
    try { activeJob.ac.abort(); } catch {}
    activeJob = null;
    return true;
  }
  return false;
}

// ─── window ─────────────────────────────────────────────────
function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 920,
    backgroundColor: "#080808",
    webPreferences: {
      preload: path.join(__dirname, "preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false
    }
  });
  win.loadFile(path.join(root, "src/renderer/index.html"));
  if (!app.isPackaged) win.webContents.openDevTools({ mode: "detach" });
}

// ─── IPC handlers ───────────────────────────────────────────

// Pipeline antigo (só metadata via unifyTechnicalMetadata) — mantido para
// compatibilidade com a UI atual. Renderer pode escolher usar isso ou qc:full.
ipcMain.handle("qc:unify", async (_event, args = {}) => {
  const policiesRoot = path.join(root, "policies");
  return await unifyTechnicalMetadata({ ...args, policiesRoot });
});

// Pipeline completo: heavy + cinemateca + verdict.
// args: { filePath, profileKey, ffmpegPath?, ffprobePath? }
ipcMain.handle("qc:full", async (event, args = {}) => {
  const { filePath, profileKey = "streaming", ffmpegPath, ffprobePath } = args;
  const profile = PROFILES[profileKey];
  if (!profile) {
    return {
      summary: { verdict: "ERROR", score: 0, total: 0, fails: 0, crits: 0, warns: 0, passes: 0, infos: 0 },
      meta: { error: `Profile desconhecido: ${profileKey}` },
      heavyChecks: [], cinematecaChecks: [], allChecks: [],
    };
  }

  const onProgress = (data) => {
    try { event.sender.send("qc:progress", data); } catch {}
  };

  const job = startNewJob();
  try {
    const result = await runFullQC({
      filePath, profile, ffmpegPath, ffprobePath, signal: job.ac.signal, onProgress,
    });
    // Limpar job ativo só se ainda for este (cancel pode ter trocado)
    if (activeJob && activeJob.id === job.id) activeJob = null;
    return result;
  } catch (err) {
    if (activeJob && activeJob.id === job.id) activeJob = null;
    return {
      summary: { verdict: "ERROR", score: 0, total: 0, fails: 0, crits: 0, warns: 0, passes: 0, infos: 0 },
      meta: { error: err?.message || String(err), filePath, profileKey },
      heavyChecks: [], cinematecaChecks: [], allChecks: [],
    };
  }
});

// Cancela job ativo, se houver. Retorna true se cancelou, false se não havia.
ipcMain.handle("qc:cancel", async () => cancelActiveJob());

// Lista de perfis disponíveis (para popular dropdown da UI).
ipcMain.handle("qc:listProfiles", async () => {
  return Object.keys(PROFILES).map(key => ({
    key,
    name: PROFILES[key].name,
    shortName: PROFILES[key].shortName,
    cinemateca: !!PROFILES[key].cinemateca,
    tipo: PROFILES[key].tipo || null,
  }));
});

// Exporta relatório a partir do último resultado QC do renderer.
// args: { kind: "ficha" | "laudo", filePath, profileKey, result, obraInfo? }
ipcMain.handle("qc:exportReport", async (_event, args = {}) => {
  const { kind = "laudo", filePath, profileKey = "streaming", result, obraInfo } = args;
  const profile = PROFILES[profileKey] || PROFILES.streaming;
  const ext = kind === "ficha" ? "docx" : "pdf";
  const title = kind === "ficha" ? "Salvar Ficha Técnica DOCX" : "Salvar Laudo PDF";
  const base = path.basename(filePath || "argo-qc").replace(/\.[^.]+$/, "");

  try {
    const save = await dialog.showSaveDialog({
      title,
      defaultPath: `${base}-${kind}.${ext}`,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }],
    });
    if (save.canceled || !save.filePath) return { canceled: true };

    const raw = filePath ? await runFFProbe(filePath) : {};
    const metadata = rawMetadataFromFFProbe(raw);
    const buffer = kind === "ficha"
      ? generateFicha({ result, metadata, profile, obraInfo })
      : buildLaudo({ result, metadata, profile, obraInfo });

    await writeFile(save.filePath, buffer);
    return { canceled: false, filePath: save.filePath };
  } catch (err) {
    return { canceled: false, error: err?.message || String(err) };
  }
});

// Extrai um único frame do vídeo em determinado timestamp via ffmpeg.
// Retorna Buffer JPEG — funciona para qualquer codec (ProRes, DNxHD, MXF…).
// args: { filePath, timeSeconds, width?, height? }
ipcMain.handle("qc:extractFrame", (_event, { filePath, timeSeconds = 0, width = 80, height = 45 }) => {
  return new Promise((resolve) => {
    if (!filePath) return resolve(null);

    // Seek antes do -i (keyframe rápido), depois extrai 1 frame JPEG em pipe
    const args = [
      "-ss", String(timeSeconds),
      "-i", filePath,
      "-vframes", "1",
      "-vf", `scale=${width}:${height}:force_original_aspect_ratio=decrease,pad=${width}:${height}:(ow-iw)/2:(oh-ih)/2:black`,
      "-f", "image2", "-c:v", "mjpeg", "-q:v", "3",
      "pipe:1",
    ];

    const chunks = [];
    let finished = false;

    const proc = spawnProc("ffmpeg", args, { stdio: ["ignore", "pipe", "ignore"] });

    proc.stdout.on("data", c => chunks.push(c));

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      try { proc.kill("SIGKILL"); } catch {}
      resolve(null);
    }, 8000);

    proc.on("error", () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(null);
    });

    proc.on("close", code => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      resolve(code === 0 && chunks.length ? Buffer.concat(chunks) : null);
    });
  });
});

// ─── lifecycle ──────────────────────────────────────────────
app.whenReady().then(() => {
  // Serve arquivos locais via argofile:// — suporta range requests (seek de vídeo)
  protocol.handle("argofile", (request) => {
    // Reconstrói o path decodificando cada segmento (preserva espaços e acentos)
    const url      = new URL(request.url);
    const filePath = decodeURIComponent(url.pathname); // caminho absoluto decodificado
    // net.fetch com file:// + path re-encoded para espaços/acentos
    const fileUrl  = "file://" + filePath.split("/").map(encodeURIComponent).join("/");
    return net.fetch(fileUrl);
  });

  createWindow();
});

app.on("before-quit", () => cancelActiveJob());

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") app.quit();
});

app.on("activate", () => {
  if (BrowserWindow.getAllWindows().length === 0) createWindow();
});
