import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_PROFILE,
  DEFAULT_SETTINGS,
  type AppLocale,
  type AppUpdateInfo,
  type AppView,
  type CueEvent,
  type HealthResponse,
  type ItemPreset,
  type Scene1Plan,
  type SceneId,
  type SessionPayload,
  type StatsOverview,
  type TrainingSession,
  type UserProfile,
  type UserSettings,
} from "./types/game";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { IosInstallBanner } from "./components/IosInstallBanner";
import { MobileBottomNav, MobileTopBar } from "./components/MobileNav";
import { SidebarNav } from "./components/SidebarNav";
import {
  evaluateSessionLevelChange,
  rankTierFromLevels,
} from "./services/adaptiveDifficulty";
import { api } from "./services/api";
import { I18nProvider, swapItemLanguage } from "./services/i18n";
import { toLocalDateStr } from "./services/localStore";
import { nativeBridge } from "./services/native";
import { soundFx } from "./services/soundFx";
import { speechManager } from "./services/speech";
import { DailyWorkoutView } from "./views/DailyWorkoutView";
import { HistoryView } from "./views/HistoryView";
import { OnboardingModal } from "./views/OnboardingModal";
import { ProUpgradeModal } from "./views/ProUpgradeModal";
import { Scene1PlayView } from "./views/Scene1PlayView";
import { Scene1SetupView } from "./views/Scene1SetupView";
import { Scene2StroopView } from "./views/Scene2StroopView";
import { Scene3MotView } from "./views/Scene3MotView";
import { Scene4GoNoGoView } from "./views/Scene4GoNoGoView";
import { ScenesHubView } from "./views/ScenesHubView";
import { SessionSummaryModal } from "./views/SessionSummaryModal";
import { SharePosterModal } from "./views/SharePosterModal";

function buildFallbackPlan(s: UserSettings): Scene1Plan {
  const isEn = s.locale === "en";
  const totalMs = s.duration_sec * 1000;
  const maxSaneSwaps = Math.max(0, Math.floor((s.duration_sec - 12) / 18));
  const swaps = Math.min(s.swap_count, maxSaneSwaps);
  const swapPoints: number[] = [];
  if (swaps > 0) {
    const startW = Math.max(8000, totalMs * 0.18);
    const endW = Math.min(totalMs - 8000, totalMs * 0.82);
    const slot = (endW - startW) / swaps;
    for (let i = 0; i < swaps; i++) {
      swapPoints.push(Math.round(startW + slot * (i + 0.5)));
    }
  }

  const events: CueEvent[] = [];
  let seq = 0;
  let cursor = 900;
  let swapIdx = 0;
  let lastKind: "item_a" | "item_b" | null = null;
  let streak = 0;
  let cues = 0;

  while (cursor <= totalMs - 600) {
    if (swapIdx < swapPoints.length && cursor >= swapPoints[swapIdx]) {
      seq += 1;
      events.push({
        seq,
        at_ms: swapPoints[swapIdx],
        kind: "hand_swap",
        label: isEn ? "Swap Hands" : "换手准备",
        speak_text: isEn ? "Swap hands" : "请换手",
        countdown_sec: s.swap_countdown_sec,
      });
      cursor = swapPoints[swapIdx] + 1100;
      swapIdx += 1;
      lastKind = null;
      streak = 0;
      continue;
    }

    let kind: "item_a" | "item_b" = Math.random() < 0.5 ? "item_a" : "item_b";
    if (streak >= 3 && lastKind) {
      kind = lastKind === "item_a" ? "item_b" : "item_a";
    }
    streak = kind === lastKind ? streak + 1 : 1;
    lastKind = kind;
    cues += 1;
    seq += 1;
    const label = kind === "item_a" ? s.item_a : s.item_b;
    events.push({
      seq,
      at_ms: cursor,
      kind,
      label,
      speak_text: label,
      countdown_sec: 0,
    });
    cursor +=
      s.min_interval_ms +
      Math.round(Math.random() * Math.max(200, s.max_interval_ms - s.min_interval_ms));
  }

  return {
    plan_id: `local-${Date.now()}`,
    item_a: s.item_a,
    item_b: s.item_b,
    duration_sec: s.duration_sec,
    swap_countdown_sec: s.swap_countdown_sec,
    expected_cues: cues,
    planned_swaps: swapIdx,
    events,
  };
}

export const App: React.FC = () => {
  const [activeView, setActiveView] = useState<AppView>("workout");
  const [health, setHealth] = useState<HealthResponse | null>(null);
  const [settings, setSettings] = useState<UserSettings>(DEFAULT_SETTINGS);
  const [profile, setProfile] = useState<UserProfile>(DEFAULT_PROFILE);
  const [profileLoaded, setProfileLoaded] = useState(false);
  const [showRetestModal, setShowRetestModal] = useState(false);
  const [presets, setPresets] = useState<ItemPreset[]>([]);
  const [stats, setStats] = useState<StatsOverview | null>(null);
  const [sessions, setSessions] = useState<TrainingSession[]>([]);
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo | null>(null);

  const [activePlan, setActivePlan] = useState<Scene1Plan | null>(null);
  const [subScenePlaying, setSubScenePlaying] = useState(false);
  const [isStarting, setIsStarting] = useState(false);
  const [summarySession, setSummarySession] = useState<TrainingSession | null>(null);
  const [adaptiveMessage, setAdaptiveMessage] = useState<string | null>(null);

  // P3 Viral Share Poster & Pro Upgrade Modals
  const [posterOpen, setPosterOpen] = useState(false);
  const [posterSession, setPosterSession] = useState<TrainingSession | null>(null);
  const [proModalOpen, setProModalOpen] = useState(false);

  const [toast, setToast] = useState<string | null>(null);
  const saveTimerRef = useRef<number | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    window.setTimeout(() => {
      setToast((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const refreshData = useCallback(async () => {
    try {
      await api.init();
      const [h, s, prof, p, st, list] = await Promise.all([
        api.getHealth(),
        api.getSettings(),
        api.getProfile(),
        api.listPresets(),
        api.getStats(),
        api.listSessions(80),
      ]);
      setHealth(h);
      setSettings(s);
      setProfile(prof);
      setProfileLoaded(true);
      setPresets(p);
      setStats(st);
      setSessions(list);
      if (s.daily_reminder_enabled) {
        void nativeBridge.configureDailyReminder(true, s.daily_reminder_time);
      }
      return true;
    } catch {
      return false;
    }
  }, []);

  useEffect(() => {
    void refreshData();
    void api.checkUpdate().then((info) => {
      if (info?.hasUpdate) setUpdateInfo(info);
    });
  }, [refreshData]);

  const handleUpdateSettings = useCallback((patch: Partial<UserSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      if (saveTimerRef.current) {
        window.clearTimeout(saveTimerRef.current);
      }
      saveTimerRef.current = window.setTimeout(() => {
        if (next.item_a.trim() && next.item_b.trim()) {
          void api.saveSettings(next).catch(() => {});
        }
      }, 260);
      return next;
    });
  }, []);

  const handleToggleLocale = useCallback(() => {
    const nextLocale: AppLocale = settings.locale === "en" ? "zh" : "en";
    const nextItemA = swapItemLanguage(settings.item_a, nextLocale);
    const nextItemB = swapItemLanguage(settings.item_b, nextLocale);
    handleUpdateSettings({
      locale: nextLocale,
      item_a: nextItemA,
      item_b: nextItemB,
    });
    showToast(nextLocale === "en" ? "Switched to English (UI + Voice)" : "已切换为简体中文（界面 + 语音）");
  }, [handleUpdateSettings, settings.item_a, settings.item_b, settings.locale, showToast]);

  const handleActivatePro = useCallback(
    async (licenseKey: string) => {
      const updated = await api.saveProfile({
        is_pro: true,
        pro_license_key: licenseKey,
        pro_activated_at: new Date().toISOString(),
      });
      setProfile(updated);
      showToast(
        settings.locale === "en"
          ? "NeuroPulse Pro Lifetime Unlocked!"
          : "恭喜！已永久解锁 NeuroPulse Pro 尊享版"
      );
    },
    [settings.locale, showToast]
  );

  const handleCompleteOnboarding = useCallback(
    async (patch: Partial<UserProfile>, goWorkout: boolean) => {
      const updated = await api.saveProfile(patch);
      setProfile(updated);
      setShowRetestModal(false);
      const st = await api.getStats();
      setStats(st);
      if (goWorkout) {
        setActiveView("workout");
      } else {
        setActiveView("scene1");
      }
      showToast(`初始神经档案已激活：${updated.rank_tier}`);
    },
    [showToast]
  );

  const handleCreatePreset = useCallback(
    async (name: string, itemA: string, itemB: string) => {
      const created = await api.createPreset({ name, item_a: itemA, item_b: itemB });
      setPresets((prev) => [created, ...prev]);
      showToast(`已保存预设「${created.name}」`);
    },
    [showToast]
  );

  const handleSelectPreset = useCallback(
    (preset: ItemPreset) => {
      handleUpdateSettings({ item_a: preset.item_a, item_b: preset.item_b });
      void api
        .markPresetUsed(preset.id)
        .then((updated) => {
          setPresets((prev) => prev.map((p) => (p.id === updated.id ? updated : p)));
        })
        .catch(() => {});
    },
    [handleUpdateSettings]
  );

  const handleDeletePreset = useCallback(
    async (presetId: number) => {
      await api.deletePreset(presetId);
      setPresets((prev) => prev.filter((p) => p.id !== presetId));
      showToast("已删除预设");
    },
    [showToast]
  );

  const startScene1Training = useCallback(
    async (overrideSettings?: UserSettings) => {
      const cfg = overrideSettings ?? settings;
      const itemA = cfg.item_a.trim();
      const itemB = cfg.item_b.trim();
      if (!itemA || !itemB || itemA === itemB) {
        showToast(
          cfg.locale === "en"
            ? "Please enter two distinct item names"
            : "请输入两种互不相同的物品名称"
        );
        return;
      }

      setIsStarting(true);
      setSummarySession(null);
      setAdaptiveMessage(null);
      soundFx.unlock();

      try {
        let plan: Scene1Plan;
        try {
          await api.saveSettings(cfg);
          plan = await api.createScene1Plan({
            item_a: itemA,
            item_b: itemB,
            duration_sec: cfg.duration_sec,
            min_interval_ms: cfg.min_interval_ms,
            max_interval_ms: cfg.max_interval_ms,
            swap_count: cfg.swap_count,
            swap_countdown_sec: cfg.swap_countdown_sec,
            locale: cfg.locale,
          });
        } catch {
          plan = buildFallbackPlan(cfg);
        }

        const countdownWords = Array.from(
          { length: cfg.swap_countdown_sec },
          (_, i) => String(i + 1)
        );
        const warmList =
          cfg.locale === "en"
            ? [itemA, itemB, "Go", "Swap hands", ...countdownWords]
            : [itemA, itemB, "开始", "请换手", "训练完成，干得漂亮", ...countdownWords];

        await speechManager.prewarm(warmList, {
          rate: cfg.speech_rate,
          volume: cfg.speech_volume,
          engine: cfg.tts_engine,
          voiceName: cfg.voice_name,
          nativeAvailable: health?.native_tts_available,
        });

        setActiveView("scene1");
        setActivePlan(plan);
      } finally {
        setIsStarting(false);
      }
    },
    [settings, health, showToast]
  );

  const persistSessionAndAdapt = useCallback(
    async (payload: SessionPayload): Promise<{ saved: TrainingSession; note: string | null }> => {
      const saved = await api.saveSession(payload);
      let note: string | null = null;

      if (settings.adaptive_enabled) {
        const sceneKey = (payload.scene_id as SceneId) || "scene_1_dual_object";
        const currentLv = profile.adaptive_levels[sceneKey] ?? 2;
        const evalRes = evaluateSessionLevelChange(
          sceneKey,
          currentLv,
          saved,
          profile.is_pro,
          settings.locale
        );
        if (evalRes.delta !== 0) {
          const nextLevels = {
            ...profile.adaptive_levels,
            [sceneKey]: evalRes.nextLevel,
          };
          const nextProfile = await api.saveProfile({
            adaptive_levels: nextLevels,
            rank_tier: rankTierFromLevels(nextLevels),
          });
          setProfile(nextProfile);
        }
        note = evalRes.message;
      }

      const [st, list] = await Promise.all([api.getStats(), api.listSessions(80)]);
      setStats(st);
      setSessions(list);
      return { saved, note };
    },
    [profile.adaptive_levels, profile.is_pro, settings.adaptive_enabled, settings.locale]
  );

  const handleFinishStandaloneSession = useCallback(
    async (payload: SessionPayload) => {
      setActivePlan(null);
      setSubScenePlaying(false);
      try {
        const { saved, note } = await persistSessionAndAdapt(payload);
        setAdaptiveMessage(note);
        setSummarySession(saved);
      } catch (err) {
        showToast(`本地记录保存失败：${err instanceof Error ? err.message : "请重试"}`);
        setSummarySession({
          ...payload,
          id: Date.now(),
          session_uid: `fallback_${Date.now()}`,
          focus_score: payload.focus_score_override ?? (payload.completed ? 95 : 75),
        });
      }
    },
    [persistSessionAndAdapt, showToast]
  );

  const handleRecordWorkoutStage = useCallback(
    async (payload: SessionPayload): Promise<TrainingSession> => {
      const { saved } = await persistSessionAndAdapt(payload);
      return saved;
    },
    [persistSessionAndAdapt]
  );

  const handleMarkWorkoutDone = useCallback(async () => {
    const updated = await api.markDailyWorkoutCompleted();
    setProfile(updated);
    showToast(
      settings.locale === "en"
        ? "Daily 5-Min Circuit Checked In!"
        : "今日 5 分钟特训打卡完成！"
    );
  }, [settings.locale, showToast]);

  const handleDeleteSession = useCallback(
    async (sessionId: number) => {
      await api.deleteSession(sessionId);
      const [st, list] = await Promise.all([api.getStats(), api.listSessions(80)]);
      setStats(st);
      setSessions(list);
      showToast(settings.locale === "en" ? "Session deleted" : "已删除该条训练记录");
    },
    [settings.locale, showToast]
  );

  const handleExportBackup = useCallback(async () => {
    const bundle = await api.exportBackup();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: "application/json;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `neuropulse-backup-${toLocalDateStr()}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
    showToast(
      settings.locale === "en" ? "Exported backup (.json)" : "已导出完整训练档案 (.json)"
    );
  }, [settings.locale, showToast]);

  const handleImportBackup = useCallback(
    async (fileText: string) => {
      try {
        const res = await api.importBackup(fileText, "merge");
        await refreshData();
        showToast(
          `恢复成功：新增合并 ${res.importedSessions} 条记录（总计 ${res.totalSessions} 条）`
        );
      } catch (err) {
        showToast(`备份导入失败：${err instanceof Error ? err.message : "文件格式无效"}`);
      }
    },
    [refreshData, showToast]
  );

  const handleUpdateReminder = useCallback(
    (enabled: boolean, timeHHMM: string) => {
      handleUpdateSettings({
        daily_reminder_enabled: enabled,
        daily_reminder_time: timeHHMM,
      });
      void nativeBridge.configureDailyReminder(enabled, timeHHMM);
      showToast(enabled ? `已开启每日 ${timeHHMM} 训练提醒` : "已关闭每日提醒");
    },
    [handleUpdateSettings, showToast]
  );

  const handleReplayHistoryConfig = useCallback(
    (s: TrainingSession) => {
      const next: UserSettings = {
        ...settings,
        item_a: s.item_a,
        item_b: s.item_b,
        duration_sec: s.configured_duration_sec,
        min_interval_ms: s.min_interval_ms,
        max_interval_ms: s.max_interval_ms,
        swap_countdown_sec: s.swap_countdown_sec,
        blind_mode: s.blind_mode,
      };
      setSettings(next);
      void api.saveSettings(next).catch(() => {});
      setActiveView("scene1");
      showToast(`已载入「${s.item_a} / ${s.item_b}」历史配置`);
    },
    [settings, showToast]
  );

  const openSharePoster = useCallback((targetSession: TrainingSession | null) => {
    setPosterSession(targetSession);
    setPosterOpen(true);
  }, []);

  const isPlayingAny = Boolean(activePlan) || subScenePlaying;
  const showOnboarding =
    profileLoaded && (!profile.onboarding_completed || showRetestModal);

  useEffect(() => {
    void nativeBridge.initMobileChrome();
  }, []);

  useEffect(() => {
    if (isPlayingAny) {
      void nativeBridge.acquireWakeLock();
    } else {
      void nativeBridge.releaseWakeLock();
    }
    return () => {
      void nativeBridge.releaseWakeLock();
    };
  }, [isPlayingAny]);

  return (
    <I18nProvider locale={settings.locale} onToggleLocale={handleToggleLocale}>
      <div className="flex flex-col md:flex-row h-[100dvh] w-screen overflow-hidden bg-[#070B14] text-slate-100">
        {!isPlayingAny && (
          <>
            <SidebarNav
              activeView={activeView}
              onSelectView={(v) => {
                setSummarySession(null);
                setActiveView(v);
              }}
              disabled={isPlayingAny}
              health={health}
              stats={stats}
              isPro={profile.is_pro}
              onOpenPro={() => setProModalOpen(true)}
              updateInfo={updateInfo}
            />
            <MobileTopBar
              activeView={activeView}
              onSelectView={(v) => {
                setSummarySession(null);
                setActiveView(v);
              }}
              health={health}
              stats={stats}
              isPro={profile.is_pro}
              onOpenPro={() => setProModalOpen(true)}
            />
            <IosInstallBanner />
          </>
        )}

        <main className="relative flex-1 min-h-0 h-full overflow-hidden">
          <ErrorBoundary label="训练舞台">
            {activePlan ? (
              <Scene1PlayView
                plan={activePlan}
                settings={settings}
                nativeTtsAvailable={Boolean(health?.native_tts_available)}
                onFinish={(p) => void handleFinishStandaloneSession(p)}
                onCancel={() => setActivePlan(null)}
              />
            ) : activeView === "workout" ? (
              <DailyWorkoutView
                settings={settings}
                profile={profile}
                nativeTtsAvailable={Boolean(health?.native_tts_available)}
                onPlayingChange={setSubScenePlaying}
                onRecordStageSession={handleRecordWorkoutStage}
                onMarkWorkoutDone={handleMarkWorkoutDone}
                onJumpScene={setActiveView}
                onOpenRetest={() => setShowRetestModal(true)}
                onShareOverviewPoster={(s) => openSharePoster(s ?? sessions[0] ?? null)}
              />
            ) : activeView === "scene1" ? (
              <Scene1SetupView
                settings={settings}
                adaptiveLevel={profile.adaptive_levels.scene_1_dual_object}
                isPro={profile.is_pro}
                presets={presets}
                health={health}
                isStarting={isStarting}
                onUpdateSettings={handleUpdateSettings}
                onStartTraining={() => void startScene1Training()}
                onCreatePreset={handleCreatePreset}
                onSelectPreset={handleSelectPreset}
                onDeletePreset={handleDeletePreset}
                onOpenPro={() => setProModalOpen(true)}
              />
            ) : activeView === "scene2" ? (
              <Scene2StroopView
                settings={settings}
                adaptiveLevel={profile.adaptive_levels.scene_2_stroop}
                nativeTtsAvailable={Boolean(health?.native_tts_available)}
                onPlayingChange={setSubScenePlaying}
                onSessionComplete={(p) => void handleFinishStandaloneSession(p)}
              />
            ) : activeView === "scene3" ? (
              <Scene3MotView
                settings={settings}
                adaptiveLevel={profile.adaptive_levels.scene_3_mot_3d}
                onPlayingChange={setSubScenePlaying}
                onSessionComplete={(p) => void handleFinishStandaloneSession(p)}
              />
            ) : activeView === "scene4" ? (
              <Scene4GoNoGoView
                settings={settings}
                adaptiveLevel={profile.adaptive_levels.scene_4_gonogo}
                nativeTtsAvailable={Boolean(health?.native_tts_available)}
                onPlayingChange={setSubScenePlaying}
                onSessionComplete={(p) => void handleFinishStandaloneSession(p)}
              />
            ) : activeView === "history" ? (
              <HistoryView
                stats={stats}
                profile={profile}
                settings={settings}
                sessions={sessions}
                onReplayConfig={handleReplayHistoryConfig}
                onJumpScene={setActiveView}
                onDeleteSession={handleDeleteSession}
                onExportBackup={handleExportBackup}
                onImportBackup={handleImportBackup}
                onUpdateReminder={handleUpdateReminder}
                onShareRadarPoster={() => openSharePoster(sessions[0] ?? null)}
              />
            ) : (
              <ScenesHubView onSelectScene={setActiveView} />
            )}
          </ErrorBoundary>
        </main>

        {!isPlayingAny && (
          <MobileBottomNav
            activeView={activeView}
            onSelectView={(v) => {
              setSummarySession(null);
              setActiveView(v);
            }}
          />
        )}

        <SessionSummaryModal
          session={summarySession}
          adaptiveMessage={adaptiveMessage}
          onSharePoster={(s) => openSharePoster(s)}
          onReplay={() => void startScene1Training()}
          onBackToSetup={() => {
            setSummarySession(null);
            setAdaptiveMessage(null);
          }}
          onViewHistory={() => {
            setSummarySession(null);
            setAdaptiveMessage(null);
            setActiveView("history");
          }}
        />

        <SharePosterModal
          open={posterOpen}
          session={posterSession}
          profile={profile}
          radar={stats?.radar}
          locale={settings.locale}
          onClose={() => setPosterOpen(false)}
          onRequestPro={() => setProModalOpen(true)}
        />

        <ProUpgradeModal
          open={proModalOpen}
          profile={profile}
          locale={settings.locale}
          onClose={() => setProModalOpen(false)}
          onActivatePro={handleActivatePro}
        />

        <OnboardingModal
          open={showOnboarding}
          isRetest={showRetestModal}
          onComplete={(patch, goWorkout) => void handleCompleteOnboarding(patch, goWorkout)}
          onCloseRetest={() => setShowRetestModal(false)}
        />

        {toast && (
          <div className="fixed bottom-20 md:bottom-5 right-4 md:right-6 z-50 rounded-2xl border border-cyan-400/40 bg-slate-900/95 px-4 py-2.5 text-xs font-semibold text-cyan-200 shadow-[0_12px_32px_-8px_rgba(0,0,0,0.75)] backdrop-blur-md">
            {toast}
          </div>
        )}
      </div>
    </I18nProvider>
  );
};

export default App;
