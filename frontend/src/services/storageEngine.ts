import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  type ItemPreset,
  type NeuroPulseBackupBundle,
  type TrainingSession,
  type UserProfile,
  type UserSettings,
} from "../types/game";

const IDB_NAME = "neuropulse_idb_v2";
const IDB_STORE = "kv";
const IDB_ROOT_KEY = "root_state";

const LEGACY_KEYS = {
  settings: "neuropulse_settings_v1",
  presets: "neuropulse_presets_v1",
  sessions: "neuropulse_sessions_v1",
  mirror: "neuropulse_v2_mirror",
} as const;

export const DEFAULT_PRESETS_SEED: Array<[string, string, string]> = [
  ["经典反应双球", "红球", "蓝球"],
  ["桌面随手拿", "水杯", "手机"],
  ["办公专注组", "钢笔", "钥匙"],
  ["徒手零道具", "左手", "右手"],
  ["果香辨识组", "苹果", "橙子"],
];

export interface PersistedRootState {
  schema_version: 2;
  settings: UserSettings;
  profile: UserProfile;
  presets: ItemPreset[];
  sessions: TrainingSession[];
}

function buildSeedPresets(): ItemPreset[] {
  const now = new Date().toISOString();
  return DEFAULT_PRESETS_SEED.map(([name, item_a, item_b], idx) => ({
    id: idx + 1,
    name,
    item_a,
    item_b,
    is_default: true,
    use_count: 0,
    created_at: now,
  }));
}

function normalizeSession(raw: Partial<TrainingSession>, fallbackIdx: number): TrainingSession {
  const id = typeof raw.id === "number" && raw.id > 0 ? raw.id : fallbackIdx;
  const startedAt = raw.started_at || new Date().toISOString();
  const endedAt = raw.ended_at || startedAt;
  const uid =
    typeof raw.session_uid === "string" && raw.session_uid.length > 0
      ? raw.session_uid
      : `${raw.scene_id || "scene_1_dual_object"}_${startedAt}_${endedAt}_${id}`;

  return {
    id,
    session_uid: uid,
    scene_id: raw.scene_id || "scene_1_dual_object",
    item_a: raw.item_a || DEFAULT_SETTINGS.item_a,
    item_b: raw.item_b || DEFAULT_SETTINGS.item_b,
    configured_duration_sec: Number(raw.configured_duration_sec ?? 60),
    actual_duration_sec: Number(raw.actual_duration_sec ?? 60),
    total_cues: Number(raw.total_cues ?? 0),
    item_a_count: Number(raw.item_a_count ?? 0),
    item_b_count: Number(raw.item_b_count ?? 0),
    swap_count_completed: Number(raw.swap_count_completed ?? 0),
    swap_countdown_sec: Number(raw.swap_countdown_sec ?? 5),
    min_interval_ms: Number(raw.min_interval_ms ?? 1400),
    max_interval_ms: Number(raw.max_interval_ms ?? 2600),
    blind_mode: Boolean(raw.blind_mode),
    completed: raw.completed ?? true,
    focus_score: Number(raw.focus_score ?? 80),
    extra_metrics: raw.extra_metrics && typeof raw.extra_metrics === "object" ? raw.extra_metrics : {},
    started_at: startedAt,
    ended_at: endedAt,
  };
}

function normalizeState(raw?: Partial<PersistedRootState> | null): PersistedRootState {
  const settings: UserSettings = {
    ...DEFAULT_SETTINGS,
    ...(raw?.settings || {}),
  };

  const profile: UserProfile = {
    ...DEFAULT_PROFILE,
    ...(raw?.profile || {}),
    adaptive_levels: {
      ...DEFAULT_PROFILE.adaptive_levels,
      ...(raw?.profile?.adaptive_levels || {}),
    },
    daily_workout_dates: Array.isArray(raw?.profile?.daily_workout_dates)
      ? Array.from(new Set(raw.profile.daily_workout_dates))
      : [],
  };

  const presets =
    Array.isArray(raw?.presets) && raw.presets.length > 0 ? raw.presets : buildSeedPresets();

  const sessions = Array.isArray(raw?.sessions)
    ? raw.sessions.map((s, idx) => normalizeSession(s, idx + 1)).slice(0, 800)
    : [];

  return {
    schema_version: 2,
    settings,
    profile,
    presets,
    sessions,
  };
}

function readLegacyLocalStorage(): Partial<PersistedRootState> | null {
  if (typeof window === "undefined") return null;
  try {
    const mirrorRaw = window.localStorage.getItem(LEGACY_KEYS.mirror);
    if (mirrorRaw) {
      return JSON.parse(mirrorRaw) as Partial<PersistedRootState>;
    }

    const sRaw = window.localStorage.getItem(LEGACY_KEYS.settings);
    const pRaw = window.localStorage.getItem(LEGACY_KEYS.presets);
    const sessRaw = window.localStorage.getItem(LEGACY_KEYS.sessions);
    if (!sRaw && !pRaw && !sessRaw) return null;

    const sessions = sessRaw ? (JSON.parse(sessRaw) as TrainingSession[]) : [];
    return {
      settings: sRaw ? { ...DEFAULT_SETTINGS, ...JSON.parse(sRaw) } : DEFAULT_SETTINGS,
      presets: pRaw ? (JSON.parse(pRaw) as ItemPreset[]) : buildSeedPresets(),
      sessions,
      // Existing v1 users with recorded sessions should not be forced through first-run onboarding
      profile: {
        ...DEFAULT_PROFILE,
        onboarding_completed: sessions.length > 0,
        safety_acknowledged: sessions.length > 0,
      },
    };
  } catch {
    return null;
  }
}

function openIdb(): Promise<IDBDatabase | null> {
  if (typeof window === "undefined" || !("indexedDB" in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function idbRead(): Promise<Partial<PersistedRootState> | null> {
  const db = await openIdb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readonly");
      const store = tx.objectStore(IDB_STORE);
      const req = store.get(IDB_ROOT_KEY);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as Partial<PersistedRootState>) || null);
      };
      req.onerror = () => {
        db.close();
        resolve(null);
      };
    } catch {
      db.close();
      resolve(null);
    }
  });
}

async function idbWrite(state: PersistedRootState): Promise<boolean> {
  const db = await openIdb();
  if (!db) return false;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(IDB_STORE, "readwrite");
      const store = tx.objectStore(IDB_STORE);
      store.put(state, IDB_ROOT_KEY);
      tx.oncomplete = () => {
        db.close();
        resolve(true);
      };
      tx.onerror = () => {
        db.close();
        resolve(false);
      };
    } catch {
      db.close();
      resolve(false);
    }
  });
}

class StorageEngine {
  private state: PersistedRootState = normalizeState(readLegacyLocalStorage());
  private initialized = false;
  private initPromise: Promise<void> | null = null;
  private driver: "electron-atomic-json" | "indexeddb" | "memory" = "memory";
  private writeChain: Promise<void> = Promise.resolve();

  public getDriver(): "electron-atomic-json" | "indexeddb" | "memory" {
    return this.driver;
  }

  public async init(): Promise<void> {
    if (this.initialized) return;
    if (this.initPromise) return this.initPromise;

    this.initPromise = (async () => {
      // Request durable storage quota on Web / PWA
      if (typeof navigator !== "undefined" && navigator.storage?.persist) {
        void navigator.storage.persist().catch(() => {});
      }

      if (typeof window !== "undefined" && window.neuropulse?.isDesktop && window.neuropulse.readStore) {
        try {
          const desktopRaw = await window.neuropulse.readStore();
          if (desktopRaw) {
            this.state = normalizeState(desktopRaw as Partial<PersistedRootState>);
            this.driver = "electron-atomic-json";
            this.initialized = true;
            return;
          }
          // Migrate legacy localStorage if present
          const legacy = readLegacyLocalStorage();
          this.state = normalizeState(legacy);
          this.driver = "electron-atomic-json";
          await this.flush();
          this.initialized = true;
          return;
        } catch {
          // Fall back to IndexedDB
        }
      }

      const idbData = await idbRead();
      if (idbData) {
        this.state = normalizeState(idbData);
        this.driver = "indexeddb";
        this.mirrorToLocalStorage();
        this.initialized = true;
        return;
      }

      const legacy = readLegacyLocalStorage();
      this.state = normalizeState(legacy);
      const ok = await idbWrite(this.state);
      this.driver = ok ? "indexeddb" : "memory";
      this.mirrorToLocalStorage();
      this.initialized = true;
    })();

    return this.initPromise;
  }

  private mirrorToLocalStorage(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(LEGACY_KEYS.mirror, JSON.stringify(this.state));
    } catch {
      // Ignore quota exceeded
    }
  }

  public async flush(): Promise<void> {
    const snapshot: PersistedRootState = JSON.parse(JSON.stringify(this.state));
    this.mirrorToLocalStorage();

    this.writeChain = this.writeChain.then(async () => {
      if (
        typeof window !== "undefined" &&
        window.neuropulse?.isDesktop &&
        window.neuropulse.writeStore
      ) {
        try {
          await window.neuropulse.writeStore(snapshot as unknown as Record<string, unknown>);
          return;
        } catch {
          // fallback to IndexedDB
        }
      }
      await idbWrite(snapshot);
    });

    return this.writeChain;
  }

  public getState(): PersistedRootState {
    return this.state;
  }

  public update(mutator: (draft: PersistedRootState) => void): PersistedRootState {
    mutator(this.state);
    void this.flush();
    return this.state;
  }

  public exportBackup(appVersion = "2.0.0"): NeuroPulseBackupBundle {
    return {
      schema_version: 2,
      exported_at: new Date().toISOString(),
      app_version: appVersion,
      settings: { ...this.state.settings },
      profile: JSON.parse(JSON.stringify(this.state.profile)),
      presets: JSON.parse(JSON.stringify(this.state.presets)),
      sessions: JSON.parse(JSON.stringify(this.state.sessions)),
    };
  }

  public async importBackup(
    rawInput: string | Partial<NeuroPulseBackupBundle>,
    mode: "merge" | "replace" = "merge"
  ): Promise<{ importedSessions: number; totalSessions: number }> {
    const parsed: Partial<NeuroPulseBackupBundle> =
      typeof rawInput === "string" ? JSON.parse(rawInput) : rawInput;

    if (!parsed || typeof parsed !== "object") {
      throw new Error("无效的备份文件格式");
    }
    if (!Array.isArray(parsed.sessions) && !parsed.settings && !parsed.profile) {
      throw new Error("备份文件中缺少 NeuroPulse 训练档案数据");
    }

    const incoming = normalizeState({
      schema_version: 2,
      settings: parsed.settings,
      profile: parsed.profile,
      presets: parsed.presets,
      sessions: parsed.sessions,
    });

    if (mode === "replace") {
      this.state = incoming;
      await this.flush();
      return {
        importedSessions: incoming.sessions.length,
        totalSessions: this.state.sessions.length,
      };
    }

    // Deduplicated merge
    const existingUids = new Set(this.state.sessions.map((s) => s.session_uid));
    let addedCount = 0;
    const mergedSessions = [...this.state.sessions];

    for (const s of incoming.sessions) {
      if (!existingUids.has(s.session_uid)) {
        existingUids.add(s.session_uid);
        mergedSessions.push(s);
        addedCount += 1;
      }
    }

    mergedSessions.sort(
      (a, b) => new Date(b.ended_at).getTime() - new Date(a.ended_at).getTime()
    );
    const reindexedSessions = mergedSessions.slice(0, 800).map((s, idx, arr) => ({
      ...s,
      id: arr.length - idx,
    }));

    // Merge custom presets by (item_a + item_b)
    const presetSig = new Set(this.state.presets.map((p) => `${p.item_a}|${p.item_b}`));
    const mergedPresets = [...this.state.presets];
    let maxPresetId = mergedPresets.reduce((m, p) => Math.max(m, p.id), 0);
    for (const p of incoming.presets) {
      const sig = `${p.item_a}|${p.item_b}`;
      if (!presetSig.has(sig)) {
        presetSig.add(sig);
        maxPresetId += 1;
        mergedPresets.push({ ...p, id: maxPresetId });
      }
    }

    const mergedWorkoutDates = Array.from(
      new Set([
        ...this.state.profile.daily_workout_dates,
        ...incoming.profile.daily_workout_dates,
      ])
    ).sort();

    this.state = {
      schema_version: 2,
      settings: { ...this.state.settings, ...(parsed.settings || {}) },
      profile: {
        ...this.state.profile,
        onboarding_completed:
          this.state.profile.onboarding_completed || incoming.profile.onboarding_completed,
        safety_acknowledged:
          this.state.profile.safety_acknowledged || incoming.profile.safety_acknowledged,
        baseline_rt_ms:
          this.state.profile.baseline_rt_ms ?? incoming.profile.baseline_rt_ms,
        baseline_stroop_acc:
          this.state.profile.baseline_stroop_acc ?? incoming.profile.baseline_stroop_acc,
        adaptive_levels: {
          scene_1_dual_object: Math.max(
            this.state.profile.adaptive_levels.scene_1_dual_object,
            incoming.profile.adaptive_levels.scene_1_dual_object
          ),
          scene_2_stroop: Math.max(
            this.state.profile.adaptive_levels.scene_2_stroop,
            incoming.profile.adaptive_levels.scene_2_stroop
          ),
          scene_3_mot_3d: Math.max(
            this.state.profile.adaptive_levels.scene_3_mot_3d,
            incoming.profile.adaptive_levels.scene_3_mot_3d
          ),
          scene_4_gonogo: Math.max(
            this.state.profile.adaptive_levels.scene_4_gonogo,
            incoming.profile.adaptive_levels.scene_4_gonogo
          ),
        },
        daily_workout_dates: mergedWorkoutDates,
        updated_at: new Date().toISOString(),
      },
      presets: mergedPresets,
      sessions: reindexedSessions,
    };

    await this.flush();
    return {
      importedSessions: addedCount,
      totalSessions: this.state.sessions.length,
    };
  }
}

export const storageEngine = new StorageEngine();
