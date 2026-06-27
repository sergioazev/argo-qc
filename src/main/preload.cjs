const { contextBridge, ipcRenderer, webUtils } = require("electron");

contextBridge.exposeInMainWorld("argoQC", {
  unify:        (args) => ipcRenderer.invoke("qc:unify", args),
  full:         (args) => ipcRenderer.invoke("qc:full", args),
  cancel:       ()     => ipcRenderer.invoke("qc:cancel"),
  listProfiles: ()     => ipcRenderer.invoke("qc:listProfiles"),
  exportReport: (args) => ipcRenderer.invoke("qc:exportReport", args),
  extractFrame: (args) => ipcRenderer.invoke("qc:extractFrame", args),
  getPathForFile: (file) => webUtils.getPathForFile(file),
  onProgress:   (cb)   => ipcRenderer.on("qc:progress", (_e, data) => cb(data)),
  offProgress:  ()     => ipcRenderer.removeAllListeners("qc:progress"),
});
