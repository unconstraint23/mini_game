import { contextBridge, ipcRenderer } from "electron";

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl?: string;
}

export interface NeuroPulseBridge {
  platform: NodeJS.Platform;
  appVersion: string;
  isDesktop: boolean;
  nativeTtsAvailable: boolean;
  readStore: () => Promise<Record<string, unknown> | null>;
  writeStore: (data: Record<string, unknown>) => Promise<boolean>;
  synthesizeNativeTts: (text: string, rate: number) => Promise<ArrayBuffer>;
  checkUpdate: () => Promise<AppUpdateInfo>;
  openExternal: (url: string) => Promise<void>;
  openDataFolder: () => Promise<void>;
}

const versionArg = process.argv.find((arg) => arg.startsWith("--neuropulse-version="));
const appVersion = versionArg ? versionArg.split("=")[1] : "2.0.0";

const nativeTtsArg = process.argv.find((arg) => arg.startsWith("--neuropulse-native-tts="));
const nativeTtsAvailable = nativeTtsArg ? nativeTtsArg.split("=")[1] === "1" : false;

const bridge: NeuroPulseBridge = {
  platform: process.platform,
  appVersion,
  isDesktop: true,
  nativeTtsAvailable,
  readStore: () => ipcRenderer.invoke("store:read"),
  writeStore: (data) => ipcRenderer.invoke("store:write", data),
  synthesizeNativeTts: async (text, rate) => {
    const bytes: Uint8Array = await ipcRenderer.invoke("tts:synthesize", { text, rate });
    return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
  },
  checkUpdate: () => ipcRenderer.invoke("app:check-update"),
  openExternal: (url) => ipcRenderer.invoke("app:open-external", url),
  openDataFolder: () => ipcRenderer.invoke("app:open-data-folder"),
};

contextBridge.exposeInMainWorld("neuropulse", bridge);
