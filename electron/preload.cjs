const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("drem", {
  loadLibrary: () => ipcRenderer.invoke("library:load"),
  saveLibrary: (data) => ipcRenderer.invoke("library:save", data),
  openFile: (options) => ipcRenderer.invoke("file:open", options),
  saveFile: (options) => ipcRenderer.invoke("file:save", options),
  info: () => ipcRenderer.invoke("app:info"),
  openDataDir: () => ipcRenderer.invoke("app:openDataDir"),
  openInbox: () => ipcRenderer.invoke("app:openInbox"),
  speech: {
    status: () => ipcRenderer.invoke("speech:status"),
    install: () => ipcRenderer.invoke("speech:install"),
    uninstall: () => ipcRenderer.invoke("speech:uninstall"),
    synthesize: (req) => ipcRenderer.invoke("speech:synthesize", req),
    onProgress: (fn) => { ipcRenderer.removeAllListeners("speech:progress"); ipcRenderer.on("speech:progress", (_e, p) => fn(p)); },
  },
  inbox: {
    list: () => ipcRenderer.invoke("inbox:list"),
    finish: (results) => ipcRenderer.invoke("inbox:finish", results),
    onChanged: (fn) => { ipcRenderer.on("inbox:changed", () => fn()); },
  },
});
