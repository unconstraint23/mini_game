import { app, BrowserWindow, ipcMain, shell } from "electron";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import https from "node:https";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

let mainWindow: BrowserWindow | null = null;
const isDev = !app.isPackaged;
const devRendererUrl = process.env.VITE_DEV_SERVER_URL || "http://127.0.0.1:5173";

const GITHUB_RELEASE_API = "https://api.github.com/repos/unconstraint23/mini_game/releases/latest";
const GITHUB_RELEASE_PAGE = "https://github.com/unconstraint23/mini_game/releases/latest";

// ============================================================================
// 1. Atomic Local JSON Persistence (replaces 200MB Python SQLite sidecar)
// ============================================================================

function getDataDir(): string {
  const dir = path.join(app.getPath("userData"), "data");
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function getStoreFilePath(): string {
  return path.join(getDataDir(), "neuropulse-store.json");
}

function readAtomicStore(): Record<string, unknown> | null {
  const filePath = getStoreFilePath();
  const backupPath = `${filePath}.bak`;

  for (const candidate of [filePath, backupPath]) {
    try {
      if (fs.existsSync(candidate)) {
        const raw = fs.readFileSync(candidate, "utf-8");
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === "object") {
          return parsed as Record<string, unknown>;
        }
      }
    } catch (err) {
      console.warn(`[NeuroPulse] Failed reading store candidate ${candidate}:`, err);
    }
  }
  return null;
}

function writeAtomicStore(data: Record<string, unknown>): boolean {
  const filePath = getStoreFilePath();
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  const backupPath = `${filePath}.bak`;

  try {
    const serialized = JSON.stringify(data, null, 2);
    fs.writeFileSync(tmpPath, serialized, "utf-8");
    if (fs.existsSync(filePath)) {
      try {
        fs.copyFileSync(filePath, backupPath);
      } catch {
        // non-fatal backup copy failure
      }
    }
    fs.renameSync(tmpPath, filePath);
    return true;
  } catch (err) {
    console.error("[NeuroPulse] Atomic store write failed:", err);
    try {
      if (fs.existsSync(tmpPath)) fs.unlinkSync(tmpPath);
    } catch {
      // ignore
    }
    return false;
  }
}

// ============================================================================
// 2. Zero-Dependency OS Native Offline TTS (macOS `say` / Win11 SAPI)
// ============================================================================

const ttsCache = new Map<string, Buffer>();
const MAX_TTS_CACHE = 128;
let detectedMacVoice: string | null | undefined = undefined;

function isNativeTtsSupported(): boolean {
  return process.platform === "darwin" || process.platform === "win32";
}

async function resolveMacChineseVoice(): Promise<string | null> {
  if (detectedMacVoice !== undefined) return detectedMacVoice;
  try {
    const { stdout } = await execFileAsync("say", ["-v", "?"], { timeout: 3000 });
    const lines = stdout.split(/\r?\n/);
    const preferred = ["Tingting", "Ting-Ting", "Sinji", "Meijia"];
    for (const name of preferred) {
      if (lines.some((line) => line.startsWith(`${name} `))) {
        detectedMacVoice = name;
        return name;
      }
    }
    const zhLine = lines.find((line) => line.includes("zh_CN") || line.includes("zh-CN"));
    detectedMacVoice = zhLine ? zhLine.split(/\s+/)[0] : null;
    return detectedMacVoice;
  } catch {
    detectedMacVoice = null;
    return null;
  }
}

async function synthesizeNativeWav(text: string, rate = 1.0): Promise<Buffer> {
  const clean = String(text || "").trim();
  if (!clean) throw new Error("Empty TTS text");

  const key = crypto
    .createHash("sha256")
    .update(`${clean}|${rate.toFixed(2)}`)
    .digest("hex")
    .slice(0, 24);

  const hit = ttsCache.get(key);
  if (hit) return hit;

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "np_tts_"));
  try {
    let wavBuf: Buffer;
    const isEnglishOnly = /^[a-zA-Z0-9\s,!.'-]+$/.test(clean) && /[a-zA-Z]/.test(clean);
    if (process.platform === "darwin") {
      const aiffPath = path.join(tmpDir, "speech.aiff");
      const wavPath = path.join(tmpDir, "speech.wav");
      const wpm = Math.max(130, Math.min(310, Math.round(185 * rate)));
      const voice = isEnglishOnly ? "Samantha" : await resolveMacChineseVoice();
      const args = ["-r", String(wpm), "-o", aiffPath];
      if (voice) args.push("-v", voice);
      args.push(clean);

      await execFileAsync("say", args, { timeout: 8000 });
      await execFileAsync(
        "afconvert",
        ["-f", "WAVE", "-d", "LEI16@22050", "-c", "1", aiffPath, wavPath],
        { timeout: 8000 }
      );
      wavBuf = fs.readFileSync(wavPath);
    } else if (process.platform === "win32") {
      const wavPath = path.join(tmpDir, "speech.wav");
      const sapiRate = Math.max(-5, Math.min(6, Math.round((rate - 1.0) * 6)));
      const escapedText = clean.replace(/'/g, "''");
      const escapedPath = wavPath.replace(/'/g, "''");
      const culturePrefix = isEnglishOnly ? "en*" : "zh*";
      const psScript = [
        "Add-Type -AssemblyName System.Speech;",
        "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;",
        `$s.Rate = ${sapiRate};`,
        `$v = $s.GetInstalledVoices() | Where-Object { $_.VoiceInfo.Culture.Name -like '${culturePrefix}' } | Select-Object -First 1;`,
        "if ($v) { $s.SelectVoice($v.VoiceInfo.Name) };",
        `$s.SetOutputToWaveFile('${escapedPath}');`,
        `$s.Speak('${escapedText}');`,
        "$s.Dispose();",
      ].join(" ");

      await execFileAsync(
        "powershell",
        ["-NoProfile", "-NonInteractive", "-Command", psScript],
        { timeout: 10000, windowsHide: true }
      );
      wavBuf = fs.readFileSync(wavPath);
    } else {
      throw new Error(`Unsupported platform for native TTS: ${process.platform}`);
    }

    if (ttsCache.size >= MAX_TTS_CACHE) {
      const oldest = ttsCache.keys().next().value;
      if (oldest) ttsCache.delete(oldest);
    }
    ttsCache.set(key, wavBuf);
    return wavBuf;
  } finally {
    try {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup errors
    }
  }
}

// ============================================================================
// 3. Silent GitHub Releases Update Checker (Offline-safe)
// ============================================================================

function compareSemver(a: string, b: string): number {
  const pa = a.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, "").split(".").map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function checkGithubReleaseUpdate(): Promise<{
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl?: string;
}> {
  const currentVersion = app.getVersion();
  return new Promise((resolve) => {
    const fallback = {
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      releaseUrl: GITHUB_RELEASE_PAGE,
    };

    const req = https.get(
      GITHUB_RELEASE_API,
      {
        timeout: 4000,
        headers: {
          "User-Agent": `NeuroPulse/${currentVersion}`,
          Accept: "application/vnd.github+json",
        },
      },
      (res) => {
        if (res.statusCode !== 200) {
          res.resume();
          resolve(fallback);
          return;
        }
        let body = "";
        res.setEncoding("utf-8");
        res.on("data", (chunk) => {
          body += chunk;
        });
        res.on("end", () => {
          try {
            const json = JSON.parse(body) as {
              tag_name?: string;
              html_url?: string;
              assets?: Array<{ name?: string; browser_download_url?: string }>;
            };
            const latestTag = (json.tag_name || "").replace(/^v/i, "");
            if (!latestTag) {
              resolve(fallback);
              return;
            }
            const hasUpdate = compareSemver(latestTag, currentVersion) > 0;
            const preferredAsset =
              process.platform === "darwin"
                ? "NeuroPulse-macOS-arm64.dmg"
                : process.platform === "win32"
                  ? "NeuroPulse-Win11-Setup.exe"
                  : "";
            const matchedAsset = json.assets?.find((a) => a.name === preferredAsset);
            resolve({
              hasUpdate,
              currentVersion,
              latestVersion: latestTag,
              releaseUrl: json.html_url || GITHUB_RELEASE_PAGE,
              downloadUrl: matchedAsset?.browser_download_url,
            });
          } catch {
            resolve(fallback);
          }
        });
      }
    );

    req.on("error", () => resolve(fallback));
    req.on("timeout", () => {
      req.destroy();
      resolve(fallback);
    });
  });
}

// ============================================================================
// 4. Window & App Lifecycle (Instant Cold Start < 150ms)
// ============================================================================

function createMainWindow(): void {
  const isMac = process.platform === "darwin";

  mainWindow = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 1024,
    minHeight: 700,
    show: false,
    backgroundColor: "#070B14",
    title: "NeuroPulse · 灵动反应训练",
    titleBarStyle: isMac ? "hiddenInset" : "default",
    trafficLightPosition: isMac ? { x: 16, y: 18 } : undefined,
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      additionalArguments: [
        `--neuropulse-version=${app.getVersion()}`,
        `--neuropulse-native-tts=${isNativeTtsSupported() ? "1" : "0"}`,
      ],
    },
  });

  mainWindow.once("ready-to-show", () => {
    mainWindow?.show();
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith("https://") || url.startsWith("http://")) {
      void shell.openExternal(url);
    }
    return { action: "deny" };
  });

  if (isDev && process.env.NEUROPULSE_USE_DIST !== "1") {
    void mainWindow.loadURL(devRendererUrl);
  } else {
    const indexHtml = path.join(__dirname, "..", "frontend", "dist", "index.html");
    void mainWindow.loadFile(indexHtml);
  }

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

const gotSingleLock = app.requestSingleInstanceLock();
if (!gotSingleLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    ipcMain.handle("store:read", () => readAtomicStore());
    ipcMain.handle("store:write", (_event, data: Record<string, unknown>) =>
      writeAtomicStore(data)
    );
    ipcMain.handle(
      "tts:synthesize",
      async (_event, payload: { text: string; rate?: number }) => {
        const buf = await synthesizeNativeWav(payload.text, payload.rate ?? 1.0);
        return new Uint8Array(buf);
      }
    );
    ipcMain.handle("app:check-update", () => checkGithubReleaseUpdate());
    ipcMain.handle("app:open-external", async (_event, url: string) => {
      if (typeof url === "string" && (url.startsWith("https://") || url.startsWith("http://"))) {
        await shell.openExternal(url);
      }
    });
    ipcMain.handle("app:open-data-folder", async () => {
      await shell.openPath(getDataDir());
    });

    createMainWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createMainWindow();
      }
    });
  });

  app.on("window-all-closed", () => {
    if (process.platform !== "darwin") {
      app.quit();
    }
  });
}
