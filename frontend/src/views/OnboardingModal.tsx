import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  CheckCircle2,
  Flame,
  ShieldAlert,
  Sparkles,
  Timer,
  Zap,
} from "lucide-react";
import type { ColorKey, UserProfile } from "../types/game";
import { computeInitialProfileFromBaseline } from "../services/adaptiveDifficulty";
import { nativeBridge } from "../services/native";
import { soundFx } from "../services/soundFx";
import { PushButton, TactileCard } from "../components/uiverse/UiverseControls";

interface OnboardingModalProps {
  open: boolean;
  isRetest?: boolean;
  onComplete: (patch: Partial<UserProfile>, goWorkout: boolean) => void;
  onCloseRetest?: () => void;
}

type Step = "intro" | "rt_test" | "stroop_test" | "result";

const MINI_STROOP: Array<{
  wordText: string;
  inkKey: ColorKey;
  inkHex: string;
}> = [
  { wordText: "蓝", inkKey: "red", inkHex: "#f43f5e" },
  { wordText: "黄", inkKey: "blue", inkHex: "#38bdf8" },
  { wordText: "红", inkKey: "green", inkHex: "#10b981" },
  { wordText: "绿", inkKey: "yellow", inkHex: "#fbbf24" },
  { wordText: "红", inkKey: "blue", inkHex: "#38bdf8" },
];

const COLOR_BUTTONS: Array<{ key: ColorKey; label: string; cls: string }> = [
  {
    key: "red",
    label: "红",
    cls: "bg-rose-500/20 border-rose-400/50 text-rose-200 hover:bg-rose-500/30",
  },
  {
    key: "blue",
    label: "蓝",
    cls: "bg-sky-500/20 border-sky-400/50 text-sky-200 hover:bg-sky-500/30",
  },
  {
    key: "green",
    label: "绿",
    cls: "bg-emerald-500/20 border-emerald-400/50 text-emerald-200 hover:bg-emerald-500/30",
  },
  {
    key: "yellow",
    label: "黄",
    cls: "bg-amber-500/20 border-amber-400/50 text-amber-200 hover:bg-amber-500/30",
  },
];

const TOTAL_RT_TRIALS = 4;

export const OnboardingModal: React.FC<OnboardingModalProps> = ({
  open,
  isRetest = false,
  onComplete,
  onCloseRetest,
}) => {
  const [step, setStep] = useState<Step>("intro");
  const [safetyChecked, setSafetyChecked] = useState(true);

  // Stage 1: Pure reaction pulse test (4 quick trials)
  const [rtTrialIdx, setRtTrialIdx] = useState(0);
  const [rtState, setRtState] = useState<"waiting" | "go" | "too_early">("waiting");
  const [rtList, setRtList] = useState<number[]>([]);
  const goTimestampRef = useRef<number>(0);
  const waitTimerRef = useRef<number | null>(null);

  // Stage 2: 5 quick Stroop ink-color trials
  const [stroopIdx, setStroopIdx] = useState(0);
  const [stroopHits, setStroopHits] = useState(0);

  // Computed result
  const [avgRt, setAvgRt] = useState(265);
  const [stroopAcc, setStroopAcc] = useState(80);

  const clearWaitTimer = useCallback(() => {
    if (waitTimerRef.current !== null) {
      window.clearTimeout(waitTimerRef.current);
      waitTimerRef.current = null;
    }
  }, []);

  const scheduleNextPulse = useCallback(() => {
    clearWaitTimer();
    setRtState("waiting");
    const delay = 950 + Math.round(Math.random() * 1150);
    waitTimerRef.current = window.setTimeout(() => {
      goTimestampRef.current = performance.now();
      setRtState("go");
      soundFx.playCuePing("item_a", 0, 0.5);
      nativeBridge.hapticLight();
    }, delay);
  }, [clearWaitTimer]);

  useEffect(() => {
    if (!open) {
      clearWaitTimer();
      return;
    }
    setStep(isRetest ? "rt_test" : "intro");
    setRtTrialIdx(0);
    setRtList([]);
    setStroopIdx(0);
    setStroopHits(0);
    if (isRetest) {
      scheduleNextPulse();
    }
    return clearWaitTimer;
  }, [open, isRetest, clearWaitTimer, scheduleNextPulse]);

  if (!open) return null;

  const handleStartCalibration = () => {
    setRtTrialIdx(0);
    setRtList([]);
    setStep("rt_test");
    scheduleNextPulse();
  };

  const handleSkipCalibration = () => {
    onComplete(
      {
        onboarding_completed: true,
        safety_acknowledged: true,
        rank_tier: "B · 敏锐专注",
      },
      false
    );
  };

  const handleRtPadDown = () => {
    if (rtState === "waiting") {
      clearWaitTimer();
      setRtState("too_early");
      soundFx.playErrorBuzz(0.35);
      waitTimerRef.current = window.setTimeout(() => {
        scheduleNextPulse();
      }, 700);
      return;
    }
    if (rtState === "go") {
      const delta = Math.max(110, Math.min(950, Math.round(performance.now() - goTimestampRef.current)));
      soundFx.playSuccessHit(0.45);
      nativeBridge.hapticMedium();
      const nextList = [...rtList, delta];
      setRtList(nextList);

      if (nextList.length >= TOTAL_RT_TRIALS) {
        clearWaitTimer();
        const mean = Math.round(nextList.reduce((a, b) => a + b, 0) / nextList.length);
        setAvgRt(mean);
        setStroopIdx(0);
        setStroopHits(0);
        setStep("stroop_test");
      } else {
        setRtTrialIdx(nextList.length);
        scheduleNextPulse();
      }
    }
  };

  const handleStroopAnswer = (picked: ColorKey) => {
    const current = MINI_STROOP[stroopIdx];
    if (!current) return;
    const ok = picked === current.inkKey;
    const nextHits = stroopHits + (ok ? 1 : 0);
    if (ok) {
      soundFx.playSuccessHit(0.45);
      nativeBridge.hapticLight();
    } else {
      soundFx.playSwapAlert(0.35);
    }

    if (stroopIdx + 1 >= MINI_STROOP.length) {
      const accPct = Math.round((nextHits / MINI_STROOP.length) * 100);
      setStroopHits(nextHits);
      setStroopAcc(accPct);
      soundFx.playSessionComplete(0.5);
      setStep("result");
    } else {
      setStroopHits(nextHits);
      setStroopIdx(stroopIdx + 1);
    }
  };

  const computed = computeInitialProfileFromBaseline(avgRt, stroopAcc);

  const finishOnboarding = (goWorkout: boolean) => {
    onComplete(
      {
        onboarding_completed: true,
        safety_acknowledged: true,
        baseline_rt_ms: avgRt,
        baseline_stroop_acc: stroopAcc,
        rank_tier: computed.rank_tier,
        adaptive_levels: computed.adaptive_levels,
      },
      goWorkout
    );
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/88 backdrop-blur-xl p-4 overflow-y-auto">
      <TactileCard className="w-full max-w-xl p-5 sm:p-7 border border-cyan-400/25 shadow-2xl my-auto">
        {step === "intro" && (
          <div className="space-y-5">
            <div className="flex items-center justify-between">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-cyan-500/15 border border-cyan-400/35 text-cyan-200">
                <Sparkles className="w-3.5 h-3.5" />
                欢迎来到 NeuroPulse v2.0
              </span>
              <span className="text-[11px] text-slate-400">100% 本地离线隐私保护</span>
            </div>

            <div>
              <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                每天 5 分钟，激活四维神经敏捷度
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-1.5 leading-relaxed">
                融合运动反应与认知心理学经典范式：通过<strong>双物换手反转、色词抗扰、3D 多球追踪、听觉急停</strong>，量化训练你的反应速度与专注耐力。
              </p>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-3 rounded-2xl bg-slate-900/75 border border-slate-800">
                <div className="font-bold text-cyan-300">⚡ 听觉切换敏捷</div>
                <div className="text-slate-400 mt-0.5">双物语音指令 + 换手映射反转</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/75 border border-slate-800">
                <div className="font-bold text-fuchsia-300">🎯 冲突冲动抑制</div>
                <div className="text-slate-400 mt-0.5">Stroop 颜色/字义双灯随机切换</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/75 border border-slate-800">
                <div className="font-bold text-sky-300">👁️ 空间工作记忆</div>
                <div className="text-slate-400 mt-0.5">Three.js 三维多目标动态追踪</div>
              </div>
              <div className="p-3 rounded-2xl bg-slate-900/75 border border-slate-800">
                <div className="font-bold text-amber-300">🛑 极限急停控制</div>
                <div className="text-slate-400 mt-0.5">Go / No-Go 毫秒级急停制动</div>
              </div>
            </div>

            <label className="flex items-start gap-2.5 p-3 rounded-2xl bg-amber-500/8 border border-amber-400/25 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={safetyChecked}
                onChange={(e) => setSafetyChecked(e.target.checked)}
                className="mt-0.5 accent-cyan-400 w-4 h-4 rounded"
              />
              <span className="text-[11px] text-slate-300 leading-relaxed">
                <strong className="text-amber-200 inline-flex items-center gap-1">
                  <ShieldAlert className="w-3.5 h-3.5 inline" />
                  健康与免责声明：
                </strong>
                本应用仅用于日常专注力与敏捷反应日常训练，<strong>非医疗器械</strong>，不用于 ADHD 等临床诊断或治疗；有光敏性癫痫史用户请谨慎开启高频视觉模式。所有训练档案仅保存在你的本地设备中。
              </span>
            </label>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-3 pt-1">
              <PushButton
                variant="cyan"
                disabled={!safetyChecked}
                onClick={handleStartCalibration}
                className="flex-1 justify-center py-3 text-sm"
              >
                <Zap className="w-4 h-4" />
                30 秒测出初始反应段位（推荐）
              </PushButton>
              <button
                type="button"
                disabled={!safetyChecked}
                onClick={handleSkipCalibration}
                className="px-4 py-2.5 rounded-2xl text-xs font-semibold text-slate-400 hover:text-white border border-slate-800 hover:border-slate-700 disabled:opacity-40 transition"
              >
                跳过测评，直接体验
              </button>
            </div>
          </div>
        )}

        {step === "rt_test" && (
          <div className="space-y-5 text-center">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold text-cyan-300">基准测评 1/2 · 纯神经反射速度</span>
              <span>
                进度 {rtTrialIdx + 1} / {TOTAL_RT_TRIALS}
              </span>
            </div>

            <div>
              <h3 className="text-lg font-extrabold text-white">圆盘变青色瞬间，立刻按下！</h3>
              <p className="text-xs text-slate-400 mt-1">
                提前抢按会重新计时 · 已测均值：
                {rtList.length > 0
                  ? ` ${Math.round(rtList.reduce((a, b) => a + b, 0) / rtList.length)} ms`
                  : " 等待首击"}
              </p>
            </div>

            <div className="py-3 flex justify-center">
              <button
                type="button"
                onPointerDown={handleRtPadDown}
                className={`w-48 h-48 sm:w-56 sm:h-56 rounded-full flex flex-col items-center justify-center select-none touch-none transition-transform active:scale-95 border-4 shadow-2xl ${
                  rtState === "go"
                    ? "bg-cyan-400/30 border-cyan-300 text-white shadow-cyan-400/40 scale-105"
                    : rtState === "too_early"
                      ? "bg-rose-500/25 border-rose-400 text-rose-200"
                      : "bg-slate-900 border-slate-700 text-slate-300"
                }`}
              >
                <Timer className="w-8 h-8 mb-2 opacity-90" />
                <span className="text-xl font-black tracking-wide">
                  {rtState === "go"
                    ? "立即点击！"
                    : rtState === "too_early"
                      ? "太快啦！等变色"
                      : "蓄力等待变色..."}
                </span>
              </button>
            </div>

            {isRetest && onCloseRetest && (
              <button
                type="button"
                onClick={onCloseRetest}
                className="text-xs text-slate-400 hover:text-white"
              >
                取消重测
              </button>
            )}
          </div>
        )}

        {step === "stroop_test" && (
          <div className="space-y-5 text-center">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span className="font-bold text-fuchsia-300">基准测评 2/2 · 色词抗干扰抑制</span>
              <span>
                第 {stroopIdx + 1} / {MINI_STROOP.length} 题
              </span>
            </div>

            <div>
              <div className="inline-block px-3 py-1 rounded-full text-xs font-extrabold bg-cyan-500/20 border border-cyan-400/40 text-cyan-200 mb-2">
                规则：忽略字义，点击文字显示的【颜色】
              </div>
              <div className="h-32 flex items-center justify-center rounded-3xl bg-slate-900/90 border border-slate-800 my-2">
                <span
                  className="text-6xl font-black select-none"
                  style={{ color: MINI_STROOP[stroopIdx]?.inkHex }}
                >
                  {MINI_STROOP[stroopIdx]?.wordText}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {COLOR_BUTTONS.map((btn) => (
                <button
                  key={btn.key}
                  type="button"
                  onPointerDown={() => handleStroopAnswer(btn.key)}
                  className={`py-4 rounded-2xl border text-lg font-black transition active:scale-95 ${btn.cls}`}
                >
                  {btn.label}色
                </button>
              ))}
            </div>
          </div>
        )}

        {step === "result" && (
          <div className="space-y-5 text-center">
            <div className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-bold bg-emerald-500/15 border border-emerald-400/40 text-emerald-200">
              <CheckCircle2 className="w-4 h-4" />
              神经基准定级完成
            </div>

            <div>
              <div className="text-xs text-slate-400">你的初始专注敏捷段位</div>
              <div className="text-2xl sm:text-3xl font-black text-transparent bg-clip-text bg-gradient-to-r from-cyan-300 via-sky-200 to-amber-300 mt-1">
                {computed.rank_tier}
              </div>
            </div>

            <div className="grid grid-cols-3 gap-3">
              <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[11px] text-slate-400">纯反射速度</div>
                <div className="text-xl font-black text-cyan-300 tabular-nums mt-1">
                  {avgRt}
                  <span className="text-xs font-normal ml-0.5">ms</span>
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[11px] text-slate-400">抗干扰准确率</div>
                <div className="text-xl font-black text-fuchsia-300 tabular-nums mt-1">
                  {stroopAcc}%
                </div>
              </div>
              <div className="p-3.5 rounded-2xl bg-slate-900/80 border border-slate-800">
                <div className="text-[11px] text-slate-400">智能起始等级</div>
                <div className="text-xl font-black text-amber-300 tabular-nums mt-1">
                  Lv.{computed.adaptive_levels.scene_1_dual_object}
                </div>
              </div>
            </div>

            <p className="text-xs text-slate-400">
              已根据你的测评结果自动校准 4 大场景的起始节奏，后续训练表现达标将自动升阶。
            </p>

            <div className="flex flex-col sm:flex-row gap-3 pt-1">
              <PushButton
                variant="cyan"
                onClick={() => finishOnboarding(true)}
                className="flex-1 justify-center py-3 text-sm"
              >
                <Flame className="w-4 h-4" />
                开启今日 5 分钟组合特训
              </PushButton>
              <button
                type="button"
                onClick={() => finishOnboarding(false)}
                className="px-4 py-2.5 rounded-2xl text-xs font-semibold text-slate-300 hover:text-white border border-slate-700 hover:border-slate-500 transition"
              >
                自由挑选单项场景
              </button>
            </div>
          </div>
        )}
      </TactileCard>
    </div>
  );
};
