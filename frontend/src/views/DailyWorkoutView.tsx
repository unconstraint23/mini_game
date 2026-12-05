import React, { useCallback, useEffect, useState } from "react";
import {
  Activity,
  Award,
  CheckCircle2,
  Eye,
  FastForward,
  Flame,
  Palette,
  Play,
  RefreshCw,
  Share2,
  Sparkles,
  Timer,
  Zap,
} from "lucide-react";
import type {
  AppView,
  Scene1Plan,
  SessionPayload,
  TrainingSession,
  UserProfile,
  UserSettings,
} from "../types/game";
import {
  getScene1AdaptiveParams,
  getScene2AdaptiveParams,
  getScene3AdaptiveParams,
  getScene4AdaptiveParams,
} from "../services/adaptiveDifficulty";
import { api } from "../services/api";
import { formatRankLabel, useI18n } from "../services/i18n";
import { toLocalDateStr } from "../services/localStore";
import { soundFx } from "../services/soundFx";
import { speechManager } from "../services/speech";
import { PushButton, TactileCard } from "../components/uiverse/UiverseControls";
import { Scene1PlayView } from "./Scene1PlayView";
import { Scene2StroopView } from "./Scene2StroopView";
import { Scene3MotView } from "./Scene3MotView";
import { Scene4GoNoGoView } from "./Scene4GoNoGoView";

interface DailyWorkoutViewProps {
  settings: UserSettings;
  profile: UserProfile;
  nativeTtsAvailable: boolean;
  onPlayingChange: (playing: boolean) => void;
  onRecordStageSession: (payload: SessionPayload) => Promise<TrainingSession>;
  onMarkWorkoutDone: () => Promise<void>;
  onJumpScene: (view: AppView) => void;
  onOpenRetest: () => void;
  onShareOverviewPoster: (lastSession?: TrainingSession | null) => void;
}

type CircuitState = "idle" | "stage" | "breather" | "summary";

export const DailyWorkoutView: React.FC<DailyWorkoutViewProps> = ({
  settings,
  profile,
  nativeTtsAvailable,
  onPlayingChange,
  onRecordStageSession,
  onMarkWorkoutDone,
  onJumpScene,
  onOpenRetest,
  onShareOverviewPoster,
}) => {
  const { locale, isEn } = useI18n();
  const [quickMode, setQuickMode] = useState(false); // false = standard ~5m, true = ~90s express
  const [circuitState, setCircuitState] = useState<CircuitState>("idle");
  const [stageIdx, setStageIdx] = useState(0); // 0..3
  const [breatherSec, setBreatherSec] = useState(8);
  const [scene1Plan, setScene1Plan] = useState<Scene1Plan | null>(null);
  const [stageResults, setStageResults] = useState<TrainingSession[]>([]);

  const todayDone = profile.daily_workout_dates.includes(toLocalDateStr());
  const levels = profile.adaptive_levels;

  const stagesMeta = [
    {
      idx: 0,
      title: isEn ? "Dual-Object Switch & Reversal" : "双物听觉与换手反转",
      sub: isEn ? "Task Switching" : "听觉切换敏捷",
      durationSec: quickMode ? 22 : 75,
      level: levels.scene_1_dual_object,
      icon: Activity,
      badge: "text-cyan-300 bg-cyan-500/15 border-cyan-400/35",
      view: "scene1" as AppView,
    },
    {
      idx: 1,
      title: isEn ? "Stroop Color-Word Conflict" : "Stroop 色词混合抗扰",
      sub: isEn ? "Impulse Inhibition" : "冲突冲动抑制",
      durationSec: quickMode ? 20 : 75,
      level: levels.scene_2_stroop,
      icon: Palette,
      badge: "text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/35",
      view: "scene2" as AppView,
    },
    {
      idx: 2,
      title: isEn ? "3D Multi-Object Tracking" : "3D 多球空间视觉追踪",
      sub: isEn ? "Spatial Memory" : "空间工作记忆",
      durationSec: quickMode ? 30 : 85,
      rounds: quickMode ? 2 : 4,
      level: levels.scene_3_mot_3d,
      icon: Eye,
      badge: "text-sky-300 bg-sky-500/15 border-sky-400/35",
      view: "scene3" as AppView,
    },
    {
      idx: 3,
      title: isEn ? "Auditory Go / No-Go Sprint" : "听觉 Go / No-Go 急停",
      sub: isEn ? "Stop Control" : "极限急停控制",
      durationSec: quickMode ? 20 : 60,
      level: levels.scene_4_gonogo,
      icon: Timer,
      badge: "text-amber-300 bg-amber-500/15 border-amber-400/35",
      view: "scene4" as AppView,
    },
  ];

  useEffect(() => {
    const active = circuitState === "stage" || circuitState === "breather";
    onPlayingChange(active);
    return () => onPlayingChange(false);
  }, [circuitState, onPlayingChange]);

  const prepareAndLaunchStage = useCallback(
    async (targetIdx: number) => {
      setStageIdx(targetIdx);
      if (targetIdx === 0) {
        const s1Params = getScene1AdaptiveParams(levels.scene_1_dual_object);
        const dur = quickMode ? 22 : 75;
        const plan = await api.createScene1Plan({
          item_a: settings.item_a || (isEn ? "Red Ball" : "红球"),
          item_b: settings.item_b || (isEn ? "Blue Ball" : "蓝球"),
          duration_sec: dur,
          min_interval_ms: s1Params.min_interval_ms,
          max_interval_ms: s1Params.max_interval_ms,
          swap_count: quickMode ? 1 : Math.min(2, s1Params.swap_count),
          swap_countdown_sec: Math.min(5, s1Params.swap_countdown_sec),
          locale,
        });
        await speechManager.prewarm(
          [settings.item_a || "红球", settings.item_b || "蓝球", "开始", "请换手", "3", "2", "1"],
          {
            rate: settings.speech_rate,
            volume: settings.speech_volume,
            engine: settings.tts_engine,
            voiceName: settings.voice_name,
            nativeAvailable: nativeTtsAvailable,
          }
        );
        setScene1Plan(plan);
      } else {
        setScene1Plan(null);
      }
      setCircuitState("stage");
    },
    [levels.scene_1_dual_object, nativeTtsAvailable, quickMode, settings]
  );

  const handleStartCircuit = async () => {
    soundFx.unlock();
    setStageResults([]);
    await prepareAndLaunchStage(0);
  };

  const handleStageFinished = async (payload: SessionPayload) => {
    const saved = await onRecordStageSession({
      ...payload,
      extra_metrics: {
        ...(payload.extra_metrics || {}),
        daily_workout: true,
      },
    });
    const nextResults = [...stageResults, saved];
    setStageResults(nextResults);

    if (stageIdx + 1 >= 4) {
      await onMarkWorkoutDone();
      soundFx.playSessionComplete(0.55);
      setCircuitState("summary");
    } else {
      setBreatherSec(8);
      setCircuitState("breather");
    }
  };

  const handleAbortCircuit = () => {
    speechManager.stop();
    setScene1Plan(null);
    setCircuitState("idle");
  };

  // Breather 8s auto countdown
  useEffect(() => {
    if (circuitState !== "breather") return;
    const timer = window.setInterval(() => {
      setBreatherSec((prev) => {
        if (prev <= 1) {
          window.clearInterval(timer);
          void prepareAndLaunchStage(stageIdx + 1);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [circuitState, prepareAndLaunchStage, stageIdx]);

  if (circuitState === "stage") {
    const banner = `今日组合特训 · 第 ${stageIdx + 1}/4 节`;
    if (stageIdx === 0 && scene1Plan) {
      return (
        <Scene1PlayView
          plan={scene1Plan}
          settings={{
            ...settings,
            scene1_feedback_mode:
              settings.scene1_feedback_mode === "voice_only"
                ? "reversal_pad"
                : settings.scene1_feedback_mode,
          }}
          nativeTtsAvailable={nativeTtsAvailable}
          workoutBanner={banner}
          onFinish={(p) => void handleStageFinished(p)}
          onCancel={handleAbortCircuit}
        />
      );
    }
    if (stageIdx === 1) {
      return (
        <Scene2StroopView
          key="workout-s2"
          settings={settings}
          adaptiveLevel={levels.scene_2_stroop}
          workoutConfig={{
            durationSec: quickMode ? 20 : 75,
            adaptiveLevel: levels.scene_2_stroop,
            banner,
            onAbortWorkout: handleAbortCircuit,
          }}
          nativeTtsAvailable={nativeTtsAvailable}
          onPlayingChange={() => {}}
          onSessionComplete={(p) => void handleStageFinished(p)}
        />
      );
    }
    if (stageIdx === 2) {
      return (
        <Scene3MotView
          key="workout-s3"
          settings={settings}
          adaptiveLevel={levels.scene_3_mot_3d}
          workoutConfig={{
            rounds: quickMode ? 2 : 4,
            adaptiveLevel: levels.scene_3_mot_3d,
            banner,
            onAbortWorkout: handleAbortCircuit,
          }}
          onPlayingChange={() => {}}
          onSessionComplete={(p) => void handleStageFinished(p)}
        />
      );
    }
    if (stageIdx === 3) {
      return (
        <Scene4GoNoGoView
          key="workout-s4"
          settings={settings}
          adaptiveLevel={levels.scene_4_gonogo}
          workoutConfig={{
            durationSec: quickMode ? 20 : 60,
            adaptiveLevel: levels.scene_4_gonogo,
            banner,
            onAbortWorkout: handleAbortCircuit,
          }}
          nativeTtsAvailable={nativeTtsAvailable}
          onPlayingChange={() => {}}
          onSessionComplete={(p) => void handleStageFinished(p)}
        />
      );
    }
  }

  if (circuitState === "breather") {
    const nextMeta = stagesMeta[stageIdx + 1];
    const lastResult = stageResults[stageResults.length - 1];
    return (
      <div className="h-full w-full flex items-center justify-center p-4 bg-[#060A13]">
        <TactileCard className="max-w-md w-full p-6 sm:p-8 text-center space-y-5 border border-cyan-400/30">
          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200">
            <CheckCircle2 className="w-3.5 h-3.5" />
            第 {stageIdx + 1}/4 节完成 · 专注评分 {lastResult?.focus_score ?? 90}
          </div>

          <div>
            <div className="text-xs text-slate-400">深呼吸放松，即将进入下一节</div>
            <h3 className="text-xl font-black text-white mt-1">{nextMeta?.title}</h3>
            <p className="text-xs text-cyan-300 mt-1">
              智能匹配难度 Lv.{nextMeta?.level} · {nextMeta?.sub}
            </p>
          </div>

          <div className="text-6xl font-black tabular-nums text-transparent bg-clip-text bg-gradient-to-b from-white to-cyan-400">
            {breatherSec}s
          </div>

          <div className="flex items-center justify-center gap-3 pt-2">
            <PushButton
              variant="cyan"
              size="md"
              onClick={() => void prepareAndLaunchStage(stageIdx + 1)}
            >
              <FastForward className="w-4 h-4" />
              <span>跳过休息立即开始</span>
            </PushButton>
            <button
              type="button"
              onClick={handleAbortCircuit}
              className="px-3.5 py-2 rounded-xl text-xs text-slate-400 hover:text-rose-300 border border-slate-800"
            >
              退出课表
            </button>
          </div>
        </TactileCard>
      </div>
    );
  }

  if (circuitState === "summary") {
    const avgScore =
      stageResults.length > 0
        ? Math.round(
            stageResults.reduce((sum, s) => sum + s.focus_score, 0) / stageResults.length
          )
        : 90;
    return (
      <div className="h-full w-full overflow-y-auto flex items-center justify-center p-4 bg-[#060A13]">
        <TactileCard className="max-w-lg w-full p-6 sm:p-8 text-center space-y-5 border border-emerald-400/35 my-auto">
          <div className="w-16 h-16 rounded-2xl bg-emerald-500/20 border border-emerald-400/45 flex items-center justify-center text-emerald-300 mx-auto">
            <Award className="w-8 h-8" />
          </div>
          <div>
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 border border-amber-400/35 px-3 py-0.5 text-xs font-bold text-amber-200">
              <Flame className="w-3.5 h-3.5" />
              今日四维特训打卡已点亮
            </span>
            <h2 className="text-2xl font-black text-white mt-2">综合专注评分 {avgScore} 分</h2>
            <p className="text-xs text-slate-400 mt-1">
              全部 4 节训练数据已同步更新至你的四维能力雷达图
            </p>
          </div>

          <div className="grid grid-cols-2 gap-2.5 text-left">
            {stageResults.map((res, idx) => (
              <div
                key={res.session_uid}
                className="p-3 rounded-2xl bg-slate-950/80 border border-slate-800"
              >
                <div className="text-[11px] text-slate-400">{stagesMeta[idx]?.sub}</div>
                <div className="text-lg font-black text-cyan-300 tabular-nums mt-0.5">
                  {res.focus_score} <span className="text-xs font-normal text-slate-500">/ 100</span>
                </div>
              </div>
            ))}
          </div>

          <div className="flex flex-col sm:flex-row gap-3 pt-2">
            <PushButton
              variant="amber"
              onClick={() => onShareOverviewPoster(stageResults[stageResults.length - 1] ?? null)}
              className="flex-1 justify-center"
            >
              <Share2 className="w-4 h-4" />
              <span>{isEn ? "Share HD Poster" : "生成四维打卡海报"}</span>
            </PushButton>
            <PushButton
              variant="cyan"
              onClick={() => {
                setCircuitState("idle");
                onJumpScene("history");
              }}
              className="flex-1 justify-center"
            >
              {isEn ? "View 4D Radar" : "查看四维雷达图"}
            </PushButton>
          </div>
        </TactileCard>
      </div>
    );
  }

  // Idle Overview Screen
  const s1Desc = getScene1AdaptiveParams(levels.scene_1_dual_object).label;
  const s2Desc = getScene2AdaptiveParams(levels.scene_2_stroop).label;
  const s3Desc = getScene3AdaptiveParams(levels.scene_3_mot_3d).label;
  const s4Desc = getScene4AdaptiveParams(levels.scene_4_gonogo).label;
  const levelDescs = [s1Desc, s2Desc, s3Desc, s4Desc];

  return (
    <div className="h-full w-full overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-7 pb-24 md:pb-10">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        {/* Hero Daily Workout Card */}
        <div className="relative overflow-hidden rounded-3xl border border-cyan-400/30 bg-gradient-to-br from-slate-900 via-[#0B162C] to-slate-950 p-5 sm:p-7 shadow-2xl">
          <div className="absolute -right-12 -top-12 w-56 h-56 rounded-full bg-cyan-500/15 blur-3xl pointer-events-none" />
          <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
            <div className="space-y-2.5 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold border ${
                    todayDone
                      ? "bg-emerald-500/15 border-emerald-400/40 text-emerald-200"
                      : "bg-amber-500/15 border-amber-400/40 text-amber-200"
                  }`}
                >
                  {todayDone ? (
                    <>
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      {isEn ? "Today's Workout Checked In" : "今日特训已完成打卡"}
                    </>
                  ) : (
                    <>
                      <Flame className="w-3.5 h-3.5" />
                      {isEn ? "5-Min Daily Circuit Ready" : "今日 5 分钟四连课表待开启"}
                    </>
                  )}
                </span>

                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                  <Sparkles className="w-3.5 h-3.5" />
                  {isEn
                    ? `Rank: ${formatRankLabel(profile.rank_tier, locale)}`
                    : `当前段位：${profile.rank_tier}`}
                </span>

                <button
                  type="button"
                  onClick={onOpenRetest}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-slate-300 hover:text-white bg-slate-900/80 border border-slate-700/80 cursor-pointer"
                >
                  <RefreshCw className="w-3 h-3" />
                  {isEn ? "Retest" : "重测基准"}
                </button>

                <button
                  type="button"
                  onClick={() => onShareOverviewPoster(null)}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] text-emerald-200 hover:text-white bg-emerald-500/15 border border-emerald-400/35 cursor-pointer"
                >
                  <Share2 className="w-3 h-3" />
                  {isEn ? "Share Poster" : "晒战绩卡"}
                </button>
              </div>

              <h2 className="text-2xl sm:text-3xl font-black text-white tracking-tight">
                {isEn
                  ? "5-Minute 4D Cognitive & Reflex Circuit"
                  : "一键串联 4 大认知维度，科学保持心流敏锐度"}
              </h2>
              <p className="text-xs sm:text-sm text-slate-300/90 leading-relaxed">
                {isEn
                  ? `Auto-calibrated to your baseline speed (${profile.baseline_rt_ms ? `${profile.baseline_rt_ms}ms` : "Standard"}) with 8-second breathers between stages.`
                  : `系统已根据你的历史准确率与基准速度（${profile.baseline_rt_ms ? `${profile.baseline_rt_ms}ms` : "默认标准"}）自动编排今日课表，关卡间留有 8 秒呼吸过渡。`}
              </p>

              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setQuickMode(false)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    !quickMode
                      ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400"
                  }`}
                >
                  {isEn ? "Standard 5-Min Circuit" : "标准 5 分钟特训"}
                </button>
                <button
                  type="button"
                  onClick={() => setQuickMode(true)}
                  className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition cursor-pointer ${
                    quickMode
                      ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
                      : "bg-slate-900/70 border-slate-800 text-slate-400"
                  }`}
                >
                  {isEn ? "90s Express Warmup" : "90 秒极速热身版"}
                </button>
              </div>
            </div>

            <div className="flex flex-col items-stretch sm:items-end gap-2.5 shrink-0">
              <PushButton
                variant="cyan"
                size="lg"
                onClick={() => void handleStartCircuit()}
                className="min-w-[220px] justify-center"
              >
                <Play className="w-5 h-5 fill-current" />
                <span>
                  {todayDone
                    ? isEn
                      ? "Run Another Circuit"
                      : "再刷一组每日特训"
                    : isEn
                      ? "Start Daily Circuit"
                      : "启动今日组合特训"}
                </span>
              </PushButton>
              <span className="text-[11px] text-slate-400 text-center sm:text-right">
                {isEn
                  ? `4 stages · ${profile.daily_workout_dates.length} days completed`
                  : `共 4 节连贯训练 · 累计打卡 ${profile.daily_workout_dates.length} 天`}
              </span>
            </div>
          </div>
        </div>

        {/* 4-Stage Workout Syllabus */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {stagesMeta.map((st, i) => {
            const Icon = st.icon;
            return (
              <TactileCard
                key={st.idx}
                className="p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-cyan-400/35 transition"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div
                      className={`w-10 h-10 rounded-2xl border flex items-center justify-center shrink-0 ${st.badge}`}
                    >
                      <Icon className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-[11px] text-slate-400 font-semibold">
                        第 {i + 1} 节 · {st.sub}
                      </div>
                      <h3 className="text-base font-extrabold text-white mt-0.5">{st.title}</h3>
                    </div>
                  </div>
                  <span className="px-2.5 py-1 rounded-xl bg-slate-950 border border-slate-800 text-xs font-bold text-cyan-300 tabular-nums shrink-0">
                    {st.rounds ? `${st.rounds} 轮` : `${st.durationSec}s`}
                  </span>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/70 text-xs">
                  <span className="text-amber-300/90 font-semibold flex items-center gap-1">
                    <Zap className="w-3.5 h-3.5" />
                    {levelDescs[i]}
                  </span>
                  <button
                    type="button"
                    onClick={() => onJumpScene(st.view)}
                    className="text-cyan-300 hover:text-cyan-200 font-semibold cursor-pointer"
                  >
                    单独练此项 →
                  </button>
                </div>
              </TactileCard>
            );
          })}
        </div>
      </div>
    </div>
  );
};
