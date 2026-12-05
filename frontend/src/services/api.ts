import { Capacitor } from "@capacitor/core";
import type {
  AppUpdateInfo,
  HealthResponse,
  ItemPreset,
  NeuroPulseBackupBundle,
  Scene1Plan,
  Scene2Plan,
  Scene4Plan,
  SessionPayload,
  StatsOverview,
  TrainingSession,
  UserProfile,
  UserSettings,
} from "../types/game";
import { localStore } from "./localStore";

function isElectronDesktop(): boolean {
  return typeof window !== "undefined" && Boolean(window.neuropulse?.isDesktop);
}

export const api = {
  isLocalOfflineMode: () => !isElectronDesktop(),

  init: async (): Promise<void> => {
    await localStore.init();
  },

  getHealth: async (): Promise<HealthResponse> => {
    await localStore.init();
    return localStore.getHealth();
  },

  getSettings: async (): Promise<UserSettings> => {
    await localStore.init();
    return localStore.getSettings();
  },

  saveSettings: async (settings: UserSettings): Promise<UserSettings> => {
    await localStore.init();
    return localStore.saveSettings(settings);
  },

  getProfile: async (): Promise<UserProfile> => {
    await localStore.init();
    return localStore.getProfile();
  },

  saveProfile: async (patch: Partial<UserProfile>): Promise<UserProfile> => {
    await localStore.init();
    return localStore.saveProfile(patch);
  },

  markDailyWorkoutCompleted: async (dateStr?: string): Promise<UserProfile> => {
    await localStore.init();
    return localStore.markDailyWorkoutCompleted(dateStr);
  },

  listPresets: async (): Promise<ItemPreset[]> => {
    await localStore.init();
    return localStore.listPresets();
  },

  createPreset: async (payload: {
    name: string;
    item_a: string;
    item_b: string;
  }): Promise<ItemPreset> => {
    await localStore.init();
    return localStore.createPreset(payload);
  },

  markPresetUsed: async (presetId: number): Promise<ItemPreset> => {
    await localStore.init();
    return localStore.markPresetUsed(presetId);
  },

  deletePreset: async (presetId: number): Promise<{ deleted: boolean }> => {
    await localStore.init();
    return localStore.deletePreset(presetId);
  },

  createScene1Plan: async (payload: {
    item_a: string;
    item_b: string;
    duration_sec: number;
    min_interval_ms: number;
    max_interval_ms: number;
    swap_count: number;
    swap_countdown_sec: number;
    locale?: "zh" | "en";
  }): Promise<Scene1Plan> => {
    return localStore.createScene1Plan(payload);
  },

  createScene2Plan: async (payload: {
    duration_sec: number;
    mode: "ink" | "mixed";
    conflict_ratio: number;
    trial_count?: number;
    locale?: "zh" | "en";
  }): Promise<Scene2Plan> => {
    return localStore.createScene2Plan(payload);
  },

  createScene4Plan: async (payload: {
    go_words: string[];
    nogo_words: string[];
    duration_sec: number;
    min_interval_ms: number;
    max_interval_ms: number;
    nogo_ratio: number;
    response_window_ms: number;
  }): Promise<Scene4Plan> => {
    return localStore.createScene4Plan(payload);
  },

  saveSession: async (payload: SessionPayload): Promise<TrainingSession> => {
    await localStore.init();
    return localStore.saveSession(payload);
  },

  listSessions: async (limit = 80, sceneId?: string): Promise<TrainingSession[]> => {
    await localStore.init();
    return localStore.listSessions(limit, sceneId);
  },

  deleteSession: async (sessionId: number): Promise<{ deleted: boolean }> => {
    await localStore.init();
    return localStore.deleteSession(sessionId);
  },

  getStats: async (): Promise<StatsOverview> => {
    await localStore.init();
    return localStore.getStats();
  },

  exportBackup: async (): Promise<NeuroPulseBackupBundle> => {
    await localStore.init();
    return localStore.exportBackup();
  },

  importBackup: async (
    rawInput: string | Partial<NeuroPulseBackupBundle>,
    mode: "merge" | "replace" = "merge"
  ): Promise<{ importedSessions: number; totalSessions: number }> => {
    await localStore.init();
    return localStore.importBackup(rawInput, mode);
  },

  checkUpdate: async (): Promise<AppUpdateInfo | null> => {
    if (isElectronDesktop() && window.neuropulse?.checkUpdate) {
      try {
        return await window.neuropulse.checkUpdate();
      } catch {
        return null;
      }
    }
    return null;
  },

  prewarmNativeTts: async (
    texts: string[],
    rate: number
  ): Promise<{ available: boolean; warmed: number }> => {
    if (isElectronDesktop() && window.neuropulse?.nativeTtsAvailable) {
      let warmed = 0;
      const unique = Array.from(new Set(texts.map((t) => t.trim()).filter(Boolean)));
      for (const text of unique) {
        try {
          await window.neuropulse.synthesizeNativeTts(text, rate);
          warmed += 1;
        } catch {
          // ignore
        }
      }
      return { available: true, warmed };
    }
    return { available: Capacitor.isNativePlatform(), warmed: 0 };
  },

  synthesizeNativeTts: async (text: string, rate: number): Promise<ArrayBuffer> => {
    if (isElectronDesktop() && window.neuropulse?.synthesizeNativeTts) {
      return window.neuropulse.synthesizeNativeTts(text, rate);
    }
    throw new Error("Desktop native TTS bridge unavailable");
  },
};
