"use strict";

// src/preload.ts
var import_electron = require("electron");
var call = async (channel, ...args) => {
  const r = await import_electron.ipcRenderer.invoke(channel, ...args);
  if (!r?.ok) throw new Error(r?.error || "\uC791\uC5C5\uC744 \uC644\uB8CC\uD560 \uC218 \uC5C6\uC2B5\uB2C8\uB2E4.");
  return r.value;
};
var bridge = {
  onProgress: (listener) => {
    const receive = (_event, message) => {
      if (typeof message === "string" && message.length <= 200) listener(message);
    };
    import_electron.ipcRenderer.on("job-progress", receive);
    return () => import_electron.ipcRenderer.removeListener("job-progress", receive);
  },
  onCloseRequest: (listener) => {
    const receive = (_event, info) => listener({ job: !!info?.job });
    import_electron.ipcRenderer.on("close-request", receive);
    return () => import_electron.ipcRenderer.removeListener("close-request", receive);
  },
  confirmClose: () => call("close-confirmed"),
  sendFeedback: (value) => call("feedback-send", value),
  checkUpdate: () => call("update-check"),
  changelog: () => call("changelog"),
  setSettings: (value) => call("settings-set", value),
  acceptNotice: (version) => call("notice-accept", version),
  openDataFolder: () => call("open-data-folder"),
  installUpdate: () => call("update-install"),
  restartApp: () => call("app-restart"),
  bootstrap: () => call("bootstrap"),
  login: (id) => call("login", id),
  selectAccount: (id) => call("select-account", id),
  disconnect: () => call("disconnect"),
  models: () => call("models"),
  connectGemini: (key, freeTierConfirmed, dataUseAccepted) => call("gemini-connect", { key, freeTierConfirmed, dataUseAccepted }),
  openGeminiSetup: () => call("gemini-setup"),
  openGeminiInfo: () => call("gemini-info"),
  notionConnect: () => call("notion-connect"),
  notionDisconnect: () => call("notion-disconnect"),
  notionFetch: (url) => call("notion-fetch", url),
  openNotion: (url) => call("open-notion", url),
  importReference: () => call("import-reference"),
  notionVideo: (p, source) => call("notion-video", p, source),
  analyzeReference: (p, model) => call("analyze-reference", p, model),
  create: (sample) => call("create", sample),
  save: (p, approve) => call("save", p, approve),
  generate: (p, model, mode, only) => call("generate", p, model, mode, only),
  continueDraft: (p, model) => call("continue-draft", p, model),
  cancel: () => call("cancel"),
  open: (id) => call("open", id),
  setInstructions: (text) => call("instructions-set", text),
  history: (id) => call("history", id),
  version: (id, r) => call("version", id, r),
  importBrief: () => call("import-brief"),
  importProject: () => call("import-project"),
  exportProject: (p, f) => call("export-project", p, f),
  usage: () => call("usage"),
  dirty: (value) => call("dirty", value),
  close: () => call("close")
};
import_electron.contextBridge.exposeInMainWorld("shotplan", Object.freeze(bridge));
