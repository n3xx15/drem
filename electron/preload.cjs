const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("recallo", {
  loadLibrary: () => ipcRenderer.invoke("library:load"),
  saveLibrary: (data) => ipcRenderer.invoke("library:save", data),
  openFile: (options) => ipcRenderer.invoke("file:open", options),
  saveFile: (options) => ipcRenderer.invoke("file:save", options),
  info: () => ipcRenderer.invoke("app:info"),
  openDataDir: () => ipcRenderer.invoke("app:openDataDir"),
});
