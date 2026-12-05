export type TtsEngineMode = "auto" | "webspeech" | "native";
export type AppLocale = "zh" | "en";

export type SceneId =
  | "scene_1_dual_object"
  | "scene_2_stroop"
  | "scene_3_mot_3d"
  | "scene_4_gonogo";

export type Scene1FeedbackMode = "reversal_pad" | "voice_tap" | "voice_only";

export interface SceneMetaInfo {
  id: SceneId;
  shortTag: string;
  title: string;
  dimensionLabel: string;
  badgeClass: string;
}

export const SCENE_META: Record<SceneId, SceneMetaInfo> = {
  scene_1_dual_object: {
    id: "scene_1_dual_object",
    shortTag: "场景 1 · 双物反应",
    title: "双物听觉反应 + 换手训练",
    dimensionLabel: "听觉切换敏捷",
    badgeClass: "bg-cyan-500/15 border-cyan-400/35 text-cyan-200",
  },
  scene_2_stroop: {
    id: "scene_2_stroop",
    shortTag: "场景 2 · Stroop",
    title: "Stroop 色词抗干扰挑战",
    dimensionLabel: "冲突冲动抑制",
    badgeClass: "bg-fuchsia-500/15 border-fuchsia-400/35 text-fuchsia-200",
  },
  scene_3_mot_3d: {
    id: "scene_3_mot_3d",
    shortTag: "场景 3 · 3D追踪",
    title: "3D 多球视觉追踪 (MOT)",
    dimensionLabel: "空间工作记忆",
    badgeClass: "bg-sky-500/15 border-sky-400/35 text-sky-200",
  },
  scene_4_gonogo: {
    id: "scene_4_gonogo",
    shortTag: "场景 4 · 急停反射",
    title: "听觉 Go / No-Go 急停反射",
    dimensionLabel: "极限急停控制",
    badgeClass: "bg-amber-500/15 border-amber-400/35 text-amber-200",
  },
};

export interface HealthResponse {
  status: string;
  version: string;
  platform: string;
  native_tts_available: boolean;
  db_path: string;
  storage_driver?: "electron-atomic-json" | "indexeddb" | "memory";
}

export interface ItemPreset {
  id: number;
  name: string;
  item_a: string;
  item_b: string;
  is_default: boolean;
  use_count: number;
  created_at: string;
}

export interface UserSettings {
  item_a: string;
  item_b: string;
  duration_sec: number;
  min_interval_ms: number;
  max_interval_ms: number;
  swap_count: number;
  swap_countdown_sec: number;
  speech_rate: number;
  speech_volume: number;
  tts_engine: TtsEngineMode;
  voice_name: string;
  sound_fx_enabled: boolean;
  blind_mode: boolean;
  enable_3d: boolean;
  scene1_feedback_mode: Scene1FeedbackMode;
  adaptive_enabled: boolean;
  daily_reminder_enabled: boolean;
  daily_reminder_time: string;
  locale: AppLocale;
}

export interface AdaptiveLevels {
  scene_1_dual_object: number;
  scene_2_stroop: number;
  scene_3_mot_3d: number;
  scene_4_gonogo: number;
}

export interface UserProfile {
  onboarding_completed: boolean;
  safety_acknowledged: boolean;
  baseline_rt_ms: number | null;
  baseline_stroop_acc: number | null;
  rank_tier: string;
  adaptive_levels: AdaptiveLevels;
  daily_workout_dates: string[];
  is_pro: boolean;
  pro_license_key: string | null;
  pro_activated_at: string | null;
  updated_at: string;
}

export type CueKind = "item_a" | "item_b" | "hand_swap";

export interface CueEvent {
  seq: number;
  at_ms: number;
  kind: CueKind;
  label: string;
  speak_text: string;
  countdown_sec: number;
}

export interface Scene1Plan {
  plan_id: string;
  item_a: string;
  item_b: string;
  duration_sec: number;
  swap_countdown_sec: number;
  expected_cues: number;
  planned_swaps: number;
  events: CueEvent[];
}

// Scene 2: Stroop
export type ColorKey = "red" | "blue" | "green" | "yellow";

export interface StroopTrial {
  seq: number;
  word_key: ColorKey;
  word_text: string;
  ink_key: ColorKey;
  rule: "ink" | "word";
  answer_key: ColorKey;
  is_conflict: boolean;
  distractor_speak: string;
}

export interface Scene2Plan {
  plan_id: string;
  mode: "ink" | "mixed";
  duration_sec: number;
  trials: StroopTrial[];
}

// Scene 4: Go / No-Go
export interface GoNoGoEvent {
  seq: number;
  at_ms: number;
  kind: "go" | "nogo";
  word: string;
  response_window_ms: number;
}

export interface Scene4Plan {
  plan_id: string;
  duration_sec: number;
  response_window_ms: number;
  go_count: number;
  nogo_count: number;
  events: GoNoGoEvent[];
}

export interface SessionPayload {
  session_uid?: string;
  scene_id: string;
  item_a: string;
  item_b: string;
  configured_duration_sec: number;
  actual_duration_sec: number;
  total_cues: number;
  item_a_count: number;
  item_b_count: number;
  swap_count_completed: number;
  swap_countdown_sec: number;
  min_interval_ms: number;
  max_interval_ms: number;
  blind_mode: boolean;
  completed: boolean;
  focus_score_override?: number;
  extra_metrics?: Record<string, number | string | boolean>;
  started_at: string;
  ended_at: string;
}

export interface TrainingSession extends SessionPayload {
  id: number;
  session_uid: string;
  focus_score: number;
}

export interface DailyActivity {
  date: string;
  sessions: number;
  duration_sec: number;
  cues: number;
}

export interface RadarScores {
  auditory_agility: number;
  impulse_inhibition: number;
  spatial_tracking: number;
  stop_control: number;
  overall_score: number;
  grade: "S" | "A" | "B" | "C";
}

export interface StatsOverview {
  total_sessions: number;
  completed_sessions: number;
  total_focus_sec: number;
  total_cues: number;
  total_swaps: number;
  streak_days: number;
  today_sessions: number;
  today_focus_sec: number;
  recent_7_days: DailyActivity[];
  radar?: RadarScores;
}

export interface NeuroPulseBackupBundle {
  schema_version: 2;
  exported_at: string;
  app_version: string;
  settings: UserSettings;
  profile: UserProfile;
  presets: ItemPreset[];
  sessions: TrainingSession[];
}

export interface AppUpdateInfo {
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  releaseUrl: string;
  downloadUrl?: string;
}

export type AppView =
  | "workout"
  | "scene1"
  | "scene2"
  | "scene3"
  | "scene4"
  | "history"
  | "scenes";

export type PlayPhase = "idle" | "ready" | "playing" | "swapping" | "paused" | "completed";

export interface NeuroPulseDesktopBridge {
  platform: string;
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

declare global {
  interface Window {
    neuropulse?: NeuroPulseDesktopBridge;
  }
}

export const DEFAULT_SETTINGS: UserSettings = {
  item_a: "红球",
  item_b: "蓝球",
  duration_sec: 120,
  min_interval_ms: 1400,
  max_interval_ms: 2600,
  swap_count: 2,
  swap_countdown_sec: 5,
  speech_rate: 1.05,
  speech_volume: 1.0,
  tts_engine: "auto",
  voice_name: "",
  sound_fx_enabled: true,
  blind_mode: false,
  enable_3d: true,
  scene1_feedback_mode: "reversal_pad",
  adaptive_enabled: true,
  daily_reminder_enabled: false,
  daily_reminder_time: "20:30",
  locale: "zh",
};

export const DEFAULT_PROFILE: UserProfile = {
  onboarding_completed: false,
  safety_acknowledged: false,
  baseline_rt_ms: null,
  baseline_stroop_acc: null,
  rank_tier: "B · 敏锐专注",
  adaptive_levels: {
    scene_1_dual_object: 2,
    scene_2_stroop: 2,
    scene_3_mot_3d: 2,
    scene_4_gonogo: 2,
  },
  daily_workout_dates: [],
  is_pro: false,
  pro_license_key: null,
  pro_activated_at: null,
  updated_at: new Date(0).toISOString(),
};
