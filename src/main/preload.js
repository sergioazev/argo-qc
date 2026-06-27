import { contextBridge, ipcRenderer, webUtils } from "electron";

// API exposta ao renderer. Cada método é um wrapper sobre IPC.
contextBridge.exposeInMainWorld("argoQC", {
  // Pipeline antigo — só metadata estrutural via unifyTechnicalMetadata
  unify: (args) => ipcRenderer.invoke("qc:unify", args),

  // Pipeline completo — heavy + cinemateca + veredito
  // args: { filePath, profileKey, ffmpegPath?, ffprobePath? }
  full: (args) => ipcRenderer.invoke("qc:full", args),

  // Cancela job ativo. Retorna true se cancelou.
  cancel: () => ipcRenderer.invoke("qc:cancel"),

  // Lista de perfis disponíveis (para dropdown na UI)
  listProfiles: () => ipcRenderer.invoke("qc:listProfiles"),

  // Exporta Ficha Técnica DOCX ou Laudo PDF.
  exportReport: (args) => ipcRenderer.invoke("qc:exportReport", args),

  // Electron 32+ não expõe mais file.path de forma confiável no renderer.
  getPathForFile: (file) => webUtils.getPathForFile(file),
});
