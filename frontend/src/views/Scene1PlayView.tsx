import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowLeftRight,
  CheckCircle2,
  EyeOff,
  Mic,
  Pause,
  Play,
  Square,
  Volume2,
  VolumeX,
  XCircle,
} from "lucide-react";
import type {
  CueEvent,
  PlayPhase,
  Scene1Plan,
  SessionPayload,
  UserSettings,
} from "../types/game";
import { CountdownOverlay } from "../components/CountdownOverlay";
import { Scene3DStage, type ActiveCueSignal } from "../components/Scene3DStage";
import { PushButton } from "../components/uiverse/UiverseControls";
import { nativeBridge } from "../services/native";
import { soundFx } from "../services/soundFx";
import { speechManager } from "../services/speech";

interface Scene1PlayViewProps {
  plan: Scene1Plan;
  settings: UserSettings;
  nativeTtsAvailable: boolean;
  workoutBanner?: string;
  onFinish: (payload: SessionPayload) => void;
  onCancel: () => void;
}

interface PendingCueTarget {
  seq: number;
  expectedSide: "left" | "right";
  firedAtPerfMs: number;
  isPostSwap: boolean;
  responded: boolean;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.ceil(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, "0")}:${String(rem).padStart(2, "0")}`;
}

function meanRounded(arr: number[]): number {
  if (arr.length === 0) return 0;
  return Math.round(arr.reduce((a, b) => a + b, 0) / arr.length);
}

export const Scene1PlayView: React.FC<Scene1PlayViewProps> = ({
  plan,
  settings,
  nativeTtsAvailable,
  workoutBanner,
  onFinish,
  onCancel,
}) => {
  const feedbackMode = settings.scene1_feedback_mode || "reversal_pad";
  const isMeasured = feedbackMode === "reversal_pad" || feedbackMode === "voice_tap";

  const [phase, setPhase] = useState<PlayPhase>("ready");
  const [readyCount, setReadyCount] = useState(3);
  const [activeElapsedMs, setActiveElapsedMs] = useState(0);
  const [isSwapped, setIsSwapped] = useState(false);

  // Swap countdown states
  const [swapWaitingSpeech, setSwapWaitingSpeech] = useState(false);
  const [swapSecondsRemaining, setSwapSecondsRemaining] = useState(plan.swap_countdown_sec);
  const [swapProgress, setSwapProgress] = useState(0);

  // Live cue & telemetry feedback
  const [activeCue, setActiveCue] = useState<ActiveCueSignal | null>(null);
  const isEn = settings.locale === "en";
  const [lastCueLabel, setLastCueLabel] = useState<string>(
    settings.locale === "en" ? "Waiting for first cue..." : "等待首个指令..."
  );
  const [lastCueKind, setLastCueKind] = useState<"item_a" | "item_b" | null>(null);
  const [recentCues, setRecentCues] = useState<CueEvent[]>([]);
  const [mutedFx, setMutedFx] = useState(!settings.sound_fx_enabled);

  // Live counters & reaction feedback pill
  const [counts, setCounts] = useState({ total: 0, a: 0, b: 0, swaps: 0, hits: 0 });
  const [liveRtBadge, setLiveRtBadge] = useState<{
    ok: boolean;
    text: string;
    key: number;
  } | null>(null);
  const [micStatus, setMicStatus] = useState<"idle" | "ready" | "fallback">("idle");
  const [micLevelPct, setMicLevelPct] = useState(0);

  const engineRef = useRef({
    phase: "ready" as PlayPhase,
    startedAtIso: new Date().toISOString(),
    activeElapsedMs: 0,
    nextEventIdx: 0,
    isSwapped: false,
    swapWaitingSpeech: false,
    swapElapsedMs: 0,
    swapTotalMs: plan.swap_countdown_sec * 1000,
    lastSpokenCountdown: -1,
    totalCues: 0,
    itemACount: 0,
    itemBCount: 0,
    swapsCompleted: 0,
    cuesSinceLastSwap: 0,
    pendingCue: null as PendingCueTarget | null,
    hits: 0,
    wrongSide: 0,
    misses: 0,
    allRtMs: [] as number[],
    steadyRtMs: [] as number[],
    postSwapRtMs: [] as number[],
    speechGateUntilPerf: 0,
    finished: false,
    mutedFx: !settings.sound_fx_enabled,
    unmounted: false,
  });

  useEffect(() => {
    engineRef.current.mutedFx = mutedFx;
  }, [mutedFx]);

  const speakOptions = useCallback(
    () => ({
      rate: settings.speech_rate,
      volume: settings.speech_volume,
      engine: settings.tts_engine,
      voiceName: settings.voice_name,
      nativeAvailable: nativeTtsAvailable,
    }),
    [settings, nativeTtsAvailable]
  );

  const recordResponse = useCallback(
    (side: "left" | "right" | "any") => {
      const eng = engineRef.current;
      if (eng.phase !== "playing" || !isMeasured) return;
      const pending = eng.pendingCue;
      if (!pending || pending.responded) return;

      const now = performance.now();
      const rtMs = Math.max(95, Math.min(3500, Math.round(now - pending.firedAtPerfMs)));
      pending.responded = true;

      const isCorrect = side === "any" || side === pending.expectedSide;
      if (isCorrect) {
        eng.hits += 1;
        eng.allRtMs.push(rtMs);
        if (pending.isPostSwap) {
          eng.postSwapRtMs.push(rtMs);
        } else {
          eng.steadyRtMs.push(rtMs);
        }
        setCounts((prev) => ({ ...prev, hits: eng.hits }));
        setLiveRtBadge({
          ok: true,
          text: `${rtMs} ms${pending.isPostSwap ? " · 换手适应!" : ""}`,
          key: pending.seq,
        });
        if (!eng.mutedFx) {
          soundFx.playCountdownTick(1, 0.25);
        }
        void nativeBridge.hapticLight();
      } else {
        eng.wrongSide += 1;
        const rightHandHint = pending.expectedSide === "left" ? "应在左手侧" : "应在右手侧";
        setLiveRtBadge({
          ok: false,
          text: `左右反了（${rightHandHint}）`,
          key: pending.seq,
        });
        void nativeBridge.hapticWarning();
      }
    },
    [isMeasured]
  );

  const finalizeSession = useCallback(
    (completed: boolean) => {
      const eng = engineRef.current;
      if (eng.finished) return;
      eng.finished = true;
      eng.phase = "completed";
      setPhase("completed");

      if (isMeasured && eng.pendingCue && !eng.pendingCue.responded) {
        eng.misses += 1;
      }

      speechManager.stop();
      if (completed) {
        if (!eng.mutedFx) {
          soundFx.playSessionComplete(0.5);
        }
        void speechManager.speak(
          isEn ? "Session complete, great job" : "训练完成，干得漂亮",
          speakOptions()
        );
      }

      let focusOverride: number | undefined;
      const extraMetrics: Record<string, number | string | boolean> = {
        feedback_mode: feedbackMode,
      };

      if (isMeasured && eng.totalCues > 0) {
        const accuracyPct = Math.round((eng.hits / eng.totalCues) * 100);
        const avgRt = meanRounded(eng.allRtMs);
        const steadyMean = meanRounded(eng.steadyRtMs);
        const postSwapMean = meanRounded(eng.postSwapRtMs);
        const swapCostMs =
          eng.postSwapRtMs.length > 0 && eng.steadyRtMs.length > 0
            ? Math.max(-150, postSwapMean - steadyMean)
            : 0;

        const speedBonus =
          avgRt > 0 ? Math.max(0, Math.min(25, Math.round((950 - avgRt) / 26))) : 0;
        const completionBonus = completed ? 10 : 0;
        focusOverride = Math.min(
          100,
          Math.max(12, Math.round(accuracyPct * 0.65 + speedBonus + completionBonus))
        );

        extraMetrics.accuracy_pct = accuracyPct;
        extraMetrics.avg_reaction_ms = avgRt;
        extraMetrics.swap_cost_ms = swapCostMs;
        extraMetrics.hits = eng.hits;
        extraMetrics.wrong_side = eng.wrongSide;
        extraMetrics.misses = eng.misses;
      }

      const payload: SessionPayload = {
        scene_id: "scene_1_dual_object",
        item_a: plan.item_a,
        item_b: plan.item_b,
        configured_duration_sec: plan.duration_sec,
        actual_duration_sec: Math.min(
          plan.duration_sec,
          Math.max(1, Math.round(eng.activeElapsedMs / 1000))
        ),
        total_cues: eng.totalCues,
        item_a_count: eng.itemACount,
        item_b_count: eng.itemBCount,
        swap_count_completed: eng.swapsCompleted,
        swap_countdown_sec: plan.swap_countdown_sec,
        min_interval_ms: settings.min_interval_ms,
        max_interval_ms: settings.max_interval_ms,
        blind_mode: settings.blind_mode,
        completed,
        focus_score_override: focusOverride,
        extra_metrics: extraMetrics,
        started_at: eng.startedAtIso,
        ended_at: new Date().toISOString(),
      };

      onFinish(payload);
    },
      [feedbackMode, isEn, isMeasured, onFinish, plan, settings, speakOptions]
  );

  const togglePause = useCallback(() => {
    const eng = engineRef.current;
    if (eng.phase === "playing") {
      eng.phase = "paused";
      setPhase("paused");
      speechManager.stop();
    } else if (eng.phase === "paused") {
      eng.phase = "playing";
      setPhase("playing");
    }
  }, []);

  const handleAbort = useCallback(() => {
    const eng = engineRef.current;
    speechManager.stop();
    if (eng.activeElapsedMs >= 5000 && eng.totalCues > 0) {
      finalizeSession(false);
    } else {
      eng.finished = true;
      onCancel();
    }
  }, [finalizeSession, onCancel]);

  // Keyboard shortcuts: Space (Pause/Resume), Escape (Stop), F/Left & J/Right (Reversal Pad)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (e.code === "Space") {
        e.preventDefault();
        togglePause();
      } else if (e.code === "Escape") {
        e.preventDefault();
        handleAbort();
      } else if (feedbackMode === "reversal_pad") {
        if (e.code === "KeyF" || e.code === "ArrowLeft") {
          e.preventDefault();
          recordResponse("left");
        } else if (e.code === "KeyJ" || e.code === "ArrowRight") {
          e.preventDefault();
          recordResponse("right");
        }
      } else if (feedbackMode === "voice_tap" && e.code === "Enter") {
        e.preventDefault();
        recordResponse("any");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [feedbackMode, togglePause, handleAbort, recordResponse]);

  // Optional Microphone Transient Detector for "voice_tap" mode (100% local memory analysis)
  useEffect(() => {
    if (feedbackMode !== "voice_tap") return;
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setMicStatus("fallback");
      return;
    }

    let stopped = false;
    let stream: MediaStream | null = null;
    let audioCtx: AudioContext | null = null;
    let raf = 0;

    navigator.mediaDevices
      .getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: false,
          autoGainControl: false,
        },
      })
      .then((mediaStream) => {
        if (stopped) {
          mediaStream.getTracks().forEach((t) => t.stop());
          return;
        }
        stream = mediaStream;
        const Ctx =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (!Ctx) {
          setMicStatus("fallback");
          return;
        }
        audioCtx = new Ctx();
        const source = audioCtx.createMediaStreamSource(mediaStream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const buf = new Uint8Array(analyser.fftSize);

        let noiseFloor = 0.025;
        let calSamples = 0;
        let lastTriggerPerf = 0;
        setMicStatus("ready");

        const loop = () => {
          if (stopped) return;
          raf = requestAnimationFrame(loop);
          analyser.getByteTimeDomainData(buf);
          let sumSq = 0;
          for (let i = 0; i < buf.length; i++) {
            const norm = (buf[i] - 128) / 128;
            sumSq += norm * norm;
          }
          const rms = Math.sqrt(sumSq / buf.length);
          setMicLevelPct(Math.min(100, Math.round(rms * 260)));

          const now = performance.now();
          const eng = engineRef.current;

          if (eng.phase === "ready" && calSamples < 60) {
            noiseFloor = noiseFloor * 0.9 + rms * 0.1;
            calSamples += 1;
            return;
          }

          if (
            eng.phase === "playing" &&
            eng.pendingCue &&
            !eng.pendingCue.responded &&
            now > eng.speechGateUntilPerf &&
            now - lastTriggerPerf > 340
          ) {
            const threshold = Math.max(0.085, noiseFloor * 3.4);
            if (rms >= threshold) {
              lastTriggerPerf = now;
              recordResponse("any");
            }
          }
        };
        raf = requestAnimationFrame(loop);
      })
      .catch(() => {
        setMicStatus("fallback");
      });

    return () => {
      stopped = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      void audioCtx?.close().catch(() => {});
    };
  }, [feedbackMode, recordResponse]);

  // Initial quick 3-2-1 prep sequence
  useEffect(() => {
    let cancelled = false;
    engineRef.current.unmounted = false;
    soundFx.unlock();

    const runReady = async () => {
      for (const n of [3, 2, 1]) {
        if (cancelled) return;
        setReadyCount(n);
        if (!engineRef.current.mutedFx) {
          soundFx.playCountdownTick(n, 0.35);
        }
        await new Promise((r) => setTimeout(r, 650));
      }
      if (cancelled) return;

      if (!engineRef.current.mutedFx) {
        soundFx.playResumeChime(0.45);
      }
      engineRef.current.startedAtIso = new Date().toISOString();
      engineRef.current.phase = "playing";
      setPhase("playing");
      void speechManager.speak(isEn ? "Go" : "开始", speakOptions());
    };

    void runReady();
    return () => {
      cancelled = true;
      engineRef.current.unmounted = true;
      speechManager.stop();
    };
  }, [isEn, speakOptions]);

  // Main monotonic 60fps game loop
  useEffect(() => {
    let rafId = 0;
    let lastTs = performance.now();
    const totalDurationMs = plan.duration_sec * 1000;

    const triggerHandSwap = (ev: CueEvent) => {
      const eng = engineRef.current;
      if (isMeasured && eng.pendingCue && !eng.pendingCue.responded) {
        eng.misses += 1;
        eng.pendingCue = null;
      }
      eng.phase = "swapping";
      eng.swapWaitingSpeech = true;
      eng.swapTotalMs = Math.max(3, ev.countdown_sec || plan.swap_countdown_sec) * 1000;
      eng.swapElapsedMs = 0;
      eng.lastSpokenCountdown = -1;

      setPhase("swapping");
      setSwapWaitingSpeech(true);
      setSwapSecondsRemaining(Math.round(eng.swapTotalMs / 1000));
      setSwapProgress(0);

      if (!eng.mutedFx) {
        soundFx.playSwapAlert(0.5);
      }
      void nativeBridge.hapticWarning();

      const safetyRelease = setTimeout(() => {
        if (!eng.unmounted && eng.phase === "swapping" && eng.swapWaitingSpeech) {
          eng.swapWaitingSpeech = false;
          setSwapWaitingSpeech(false);
        }
      }, 1500);

      void speechManager.speak(ev.speak_text || "请换手", speakOptions()).finally(() => {
        clearTimeout(safetyRelease);
        if (!eng.unmounted && eng.phase === "swapping" && eng.swapWaitingSpeech) {
          eng.swapWaitingSpeech = false;
          setSwapWaitingSpeech(false);
        }
      });
    };

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      const dt = Math.min(100, now - lastTs);
      lastTs = now;

      const eng = engineRef.current;
      if (eng.finished || eng.unmounted) return;

      if (eng.phase === "playing") {
        eng.activeElapsedMs += dt;
        setActiveElapsedMs(eng.activeElapsedMs);

        while (
          eng.nextEventIdx < plan.events.length &&
          eng.activeElapsedMs >= plan.events[eng.nextEventIdx].at_ms
        ) {
          const ev = plan.events[eng.nextEventIdx];
          eng.nextEventIdx += 1;

          if (ev.kind === "hand_swap") {
            triggerHandSwap(ev);
            return;
          }

          if (isMeasured && eng.pendingCue && !eng.pendingCue.responded) {
            eng.misses += 1;
          }

          eng.totalCues += 1;
          if (ev.kind === "item_a") {
            eng.itemACount += 1;
          } else {
            eng.itemBCount += 1;
          }

          const isItemInLeftHand =
            (ev.kind === "item_a" && !eng.isSwapped) ||
            (ev.kind === "item_b" && eng.isSwapped);
          const expectedSide: "left" | "right" = isItemInLeftHand ? "left" : "right";

          eng.pendingCue = {
            seq: ev.seq,
            expectedSide,
            firedAtPerfMs: performance.now(),
            isPostSwap: eng.swapsCompleted > 0 && eng.cuesSinceLastSwap < 3,
            responded: false,
          };
          eng.cuesSinceLastSwap += 1;
          // Gate speaker acoustic bleed for 360ms in voice_tap mode
          eng.speechGateUntilPerf = performance.now() + 360;

          setCounts({
            total: eng.totalCues,
            a: eng.itemACount,
            b: eng.itemBCount,
            swaps: eng.swapsCompleted,
            hits: eng.hits,
          });
          setActiveCue({ seq: ev.seq, kind: ev.kind });
          setLastCueLabel(ev.label);
          setLastCueKind(ev.kind);
          setRecentCues((prev) => [ev, ...prev].slice(0, 8));

          if (!eng.mutedFx) {
            const pan = settings.blind_mode ? 0 : isItemInLeftHand ? -0.55 : 0.55;
            soundFx.playCuePing(ev.kind, pan, 0.3);
          }

          void speechManager.speak(ev.speak_text, speakOptions());
        }

        if (eng.activeElapsedMs >= totalDurationMs) {
          finalizeSession(true);
        }
      } else if (eng.phase === "swapping") {
        if (eng.swapWaitingSpeech) {
          return;
        }

        eng.swapElapsedMs += dt;
        const progress = Math.min(1, eng.swapElapsedMs / eng.swapTotalMs);
        const remainingSec = Math.ceil((eng.swapTotalMs - eng.swapElapsedMs) / 1000);

        setSwapProgress(progress);
        setSwapSecondsRemaining(Math.max(1, remainingSec));

        if (remainingSec >= 1 && remainingSec !== eng.lastSpokenCountdown) {
          eng.lastSpokenCountdown = remainingSec;
          if (!eng.mutedFx) {
            soundFx.playCountdownTick(remainingSec, 0.48);
          }
          void speechManager.speak(String(remainingSec), {
            ...speakOptions(),
            rate: Math.max(1.05, settings.speech_rate),
          });
        }

        if (eng.swapElapsedMs >= eng.swapTotalMs) {
          eng.isSwapped = !eng.isSwapped;
          eng.swapsCompleted += 1;
          eng.cuesSinceLastSwap = 0;
          eng.pendingCue = null;
          eng.phase = "playing";

          setIsSwapped(eng.isSwapped);
          setCounts({
            total: eng.totalCues,
            a: eng.itemACount,
            b: eng.itemBCount,
            swaps: eng.swapsCompleted,
            hits: eng.hits,
          });
          setPhase("playing");
          setSwapProgress(0);

          if (!eng.mutedFx) {
            soundFx.playResumeChime(0.5);
          }
          void nativeBridge.hapticSuccess();
          void speechManager.speak(isEn ? "Go" : "开始", speakOptions());
        }
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isEn, isMeasured, plan, settings, speakOptions, finalizeSession]);

  const remainingSec = Math.max(0, plan.duration_sec - activeElapsedMs / 1000);
  const overallProgressPct = Math.min(100, (activeElapsedMs / (plan.duration_sec * 1000)) * 100);

  const currentLeftItem = isSwapped ? plan.item_b : plan.item_a;
  const currentRightItem = isSwapped ? plan.item_a : plan.item_b;
  const nextLeftItem = isSwapped ? plan.item_a : plan.item_b;
  const nextRightItem = isSwapped ? plan.item_b : plan.item_a;

  const leftActive =
    !settings.blind_mode &&
    phase === "playing" &&
    ((lastCueKind === "item_a" && !isSwapped) || (lastCueKind === "item_b" && isSwapped));
  const rightActive =
    !settings.blind_mode &&
    phase === "playing" &&
    ((lastCueKind === "item_b" && !isSwapped) || (lastCueKind === "item_a" && isSwapped));

  return (
    <div className="relative h-full w-full flex flex-col overflow-hidden bg-[#060A13] select-none">
      {/* Fullscreen Three.js 3D Arena Background */}
      <div className="absolute inset-0 z-0">
        <Scene3DStage
          enabled={settings.enable_3d}
          phase={phase}
          isSwapped={isSwapped}
          swapProgress={swapProgress}
          blindMode={settings.blind_mode}
          activeCue={activeCue}
        />
      </div>

      <div className="absolute inset-0 z-0 bg-[radial-gradient(circle_at_center,transparent_30%,rgba(5,8,16,0.82)_100%)] pointer-events-none" />

      {/* Top HUD Bar */}
      <header className="relative z-20 safe-top px-3.5 sm:px-6 pb-2 sm:pb-3">
        <div className="mx-auto max-w-5xl rounded-2xl border border-slate-800/80 bg-slate-950/75 backdrop-blur-xl px-3.5 sm:px-5 py-3 shadow-xl">
          {workoutBanner && (
            <div className="mb-2 text-[11px] font-bold text-amber-300 flex items-center justify-between border-b border-slate-800/80 pb-1.5">
              <span>🔥 {workoutBanner}</span>
              <span className="text-slate-400">保持专注 · 自动衔接下一节</span>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2.5 sm:gap-4">
            <div className="flex items-center gap-3 sm:gap-4">
              <div className="flex items-center gap-2">
                <span
                  className={`w-2.5 h-2.5 rounded-full ${
                    phase === "playing"
                      ? "bg-emerald-400 shadow-[0_0_12px_#34d399] animate-pulse"
                      : phase === "swapping"
                        ? "bg-amber-400 shadow-[0_0_12px_#fbbf24] animate-ping"
                        : "bg-slate-400"
                  }`}
                />
                <span className="text-2xl sm:text-3xl font-black tabular-nums tracking-tight text-white">
                  {formatClock(remainingSec)}
                </span>
              </div>

              <div className="h-5 sm:h-6 w-px bg-slate-800" />

              <div className="flex items-center gap-2.5 sm:gap-4 text-[11px] sm:text-xs text-slate-400">
                <div>
                  指令{" "}
                  <span className="text-cyan-300 font-bold tabular-nums">{counts.total}</span>
                </div>
                {isMeasured && (
                  <div>
                    命中{" "}
                    <span className="text-emerald-300 font-bold tabular-nums">
                      {counts.hits}/{counts.total}
                    </span>
                  </div>
                )}
                <div>
                  换手{" "}
                  <span className="text-amber-300 font-bold tabular-nums">
                    {counts.swaps}/{plan.planned_swaps}
                  </span>
                </div>
                {settings.blind_mode && (
                  <span className="hidden sm:inline-flex items-center gap-1 rounded-full bg-indigo-500/20 border border-indigo-400/40 px-2.5 py-0.5 text-[11px] font-semibold text-indigo-200">
                    <EyeOff className="w-3 h-3" />
                    纯盲听
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <button
                type="button"
                title={mutedFx ? "开启提示音效" : "静音提示音效"}
                onClick={() => setMutedFx((v) => !v)}
                className="w-9 h-9 rounded-xl bg-slate-900 border border-slate-700/80 text-slate-300 hover:text-cyan-300 flex items-center justify-center cursor-pointer"
              >
                {mutedFx ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
              </button>

              {(phase === "playing" || phase === "paused") && (
                <PushButton variant="ghost" size="sm" onClick={togglePause}>
                  {phase === "paused" ? (
                    <>
                      <Play className="w-3.5 h-3.5 fill-current" />
                      <span>继续</span>
                    </>
                  ) : (
                    <>
                      <Pause className="w-3.5 h-3.5" />
                      <span>暂停</span>
                    </>
                  )}
                </PushButton>
              )}

              <PushButton variant="rose" size="sm" onClick={handleAbort}>
                <Square className="w-3.5 h-3.5 fill-current" />
                <span>结束训练</span>
              </PushButton>
            </div>
          </div>

          <div className="mt-3 h-1.5 w-full rounded-full bg-slate-800/90 overflow-hidden">
            <div
              className="h-full rounded-full bg-gradient-to-r from-cyan-400 via-sky-400 to-amber-400 shadow-[0_0_12px_rgba(34,211,238,0.65)] transition-[width] duration-150"
              style={{ width: `${overallProgressPct}%` }}
            />
          </div>
        </div>
      </header>

      {/* Center Stage Live Visual Cue & Interactive Reversal Pads */}
      <main className="relative z-10 flex-1 flex flex-col items-center justify-between px-4 sm:px-6 py-3 sm:py-4 safe-bottom">
        <div className="mt-1 sm:mt-2 flex flex-col items-center text-center">
          {settings.blind_mode ? (
            <div className="flex flex-col items-center mt-6">
              <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full border-2 border-cyan-400/35 bg-cyan-500/10 flex items-center justify-center ui-ambient-breathe shadow-[0_0_45px_rgba(34,211,238,0.25)]">
                <EyeOff className="w-8 h-8 sm:w-9 sm:h-9 text-cyan-300/90" />
              </div>
              <div className="mt-3 text-lg font-bold text-slate-200">纯听觉专注进行中</div>
              <div className="text-xs text-slate-400 mt-1">
                聆听语音指令并{feedbackMode === "reversal_pad" ? "点击下方左/右侧应答垫" : "执行动作"}
              </div>
            </div>
          ) : (
            <div className="min-h-[88px] sm:min-h-[108px] flex flex-col items-center justify-center">
              <span className="text-[11px] uppercase tracking-[0.22em] text-slate-400 font-semibold mb-1.5">
                当前语音指令
              </span>
              <div
                key={activeCue?.seq ?? "init"}
                className={`text-4xl sm:text-5xl md:text-6xl font-black tracking-tight ui-cue-pop ${
                  lastCueKind === "item_a"
                    ? "text-transparent bg-clip-text bg-gradient-to-r from-cyan-200 via-cyan-400 to-sky-400 drop-shadow-[0_0_28px_rgba(34,211,238,0.55)]"
                    : lastCueKind === "item_b"
                      ? "text-transparent bg-clip-text bg-gradient-to-r from-amber-200 via-orange-400 to-rose-400 drop-shadow-[0_0_28px_rgba(249,115,22,0.55)]"
                      : "text-slate-400 text-xl sm:text-2xl font-bold"
                }`}
              >
                {lastCueLabel}
              </div>
            </div>
          )}

          {/* Live Reaction Time / Swap Cost Feedback Pill */}
          {isMeasured && liveRtBadge && (
            <div
              key={liveRtBadge.key}
              className={`mt-2 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full text-xs font-extrabold border ui-cue-pop ${
                liveRtBadge.ok
                  ? "bg-emerald-500/20 border-emerald-400/50 text-emerald-200"
                  : "bg-rose-500/20 border-rose-400/50 text-rose-200"
              }`}
            >
              {liveRtBadge.ok ? (
                <CheckCircle2 className="w-3.5 h-3.5" />
              ) : (
                <XCircle className="w-3.5 h-3.5" />
              )}
              <span>{liveRtBadge.text}</span>
            </div>
          )}
        </div>

        {/* Bottom Interactive Reversal Pads / Voice-Tap Pad / Holding Cards */}
        <div className="w-full max-w-4xl space-y-3 sm:space-y-3.5 pb-2 sm:pb-3">
          {feedbackMode === "voice_tap" && (
            <button
              type="button"
              onPointerDown={() => recordResponse("any")}
              className="w-full rounded-2xl border border-amber-400/45 bg-slate-950/80 backdrop-blur-xl p-3.5 flex items-center justify-between gap-3 active:scale-[0.99] transition cursor-pointer"
            >
              <div className="flex items-center gap-2.5 text-left">
                <div className="w-9 h-9 rounded-xl bg-amber-500/20 border border-amber-400/40 flex items-center justify-center text-amber-300">
                  <Mic className="w-4 h-4" />
                </div>
                <div>
                  <div className="text-xs sm:text-sm font-bold text-white">
                    {micStatus === "ready"
                      ? "声控测速已就绪：用对应物品轻敲桌面 / 喊声（也可轻触此条）"
                      : "未开启麦克风权限：请直接轻触此应答条记录反应速度"}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    左手：{currentLeftItem} · 右手：{currentRightItem}
                  </div>
                </div>
              </div>
              {micStatus === "ready" && (
                <div className="w-20 h-2 rounded-full bg-slate-800 overflow-hidden shrink-0">
                  <div
                    className="h-full bg-amber-400 transition-all duration-75"
                    style={{ width: `${micLevelPct}%` }}
                  />
                </div>
              )}
            </button>
          )}

          <div className="grid grid-cols-2 gap-3 sm:gap-5">
            {/* Left Hand Card / Tactile Reversal Pad */}
            <button
              type="button"
              disabled={feedbackMode !== "reversal_pad"}
              onPointerDown={() => {
                if (feedbackMode === "reversal_pad") recordResponse("left");
              }}
              className={`text-left rounded-2xl border px-3.5 py-4 sm:px-5 sm:py-5 backdrop-blur-xl transition-all duration-150 touch-none ${
                feedbackMode === "reversal_pad"
                  ? "cursor-pointer active:scale-95 hover:border-cyan-400/70"
                  : "cursor-default"
              } ${
                leftActive
                  ? "border-cyan-400 bg-cyan-500/20 shadow-[0_0_38px_-6px_rgba(34,211,238,0.7)] scale-[1.02]"
                  : "border-slate-800/80 bg-slate-950/75"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
                <span className="font-semibold">
                  当前左手{feedbackMode === "reversal_pad" ? " · 点击 / 按 F" : ""}
                </span>
                {isSwapped && (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 bg-amber-500/15 px-1.5 sm:px-2 py-0.5 rounded-full">
                    <ArrowLeftRight className="w-2.5 h-2.5" />
                    已反转
                  </span>
                )}
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-white truncate">
                {currentLeftItem}
              </div>
            </button>

            {/* Right Hand Card / Tactile Reversal Pad */}
            <button
              type="button"
              disabled={feedbackMode !== "reversal_pad"}
              onPointerDown={() => {
                if (feedbackMode === "reversal_pad") recordResponse("right");
              }}
              className={`text-right rounded-2xl border px-3.5 py-4 sm:px-5 sm:py-5 backdrop-blur-xl transition-all duration-150 touch-none ${
                feedbackMode === "reversal_pad"
                  ? "cursor-pointer active:scale-95 hover:border-orange-400/70"
                  : "cursor-default"
              } ${
                rightActive
                  ? "border-orange-400 bg-orange-500/20 shadow-[0_0_38px_-6px_rgba(249,115,22,0.7)] scale-[1.02]"
                  : "border-slate-800/80 bg-slate-950/75"
              }`}
            >
              <div className="flex items-center justify-between text-[11px] sm:text-xs text-slate-400">
                {isSwapped ? (
                  <span className="inline-flex items-center gap-1 text-[10px] text-amber-300 bg-amber-500/15 px-1.5 sm:px-2 py-0.5 rounded-full">
                    <ArrowLeftRight className="w-2.5 h-2.5" />
                    已反转
                  </span>
                ) : (
                  <span />
                )}
                <span className="font-semibold">
                  {feedbackMode === "reversal_pad" ? "按 J / 点击 · " : ""}当前右手
                </span>
              </div>
              <div className="mt-1.5 text-xl sm:text-2xl font-extrabold text-white truncate">
                {currentRightItem}
              </div>
            </button>
          </div>

          {!settings.blind_mode && (
            <div className="flex items-center justify-center gap-2 min-h-[28px] overflow-hidden">
              {recentCues.map((ev, idx) => (
                <span
                  key={ev.seq}
                  className={`rounded-full px-3 py-0.5 text-xs font-semibold border transition-opacity ${
                    ev.kind === "item_a"
                      ? "bg-cyan-500/15 border-cyan-400/35 text-cyan-200"
                      : "bg-orange-500/15 border-orange-400/35 text-orange-200"
                  }`}
                  style={{ opacity: Math.max(0.25, 1 - idx * 0.13) }}
                >
                  {ev.label}
                </span>
              ))}
            </div>
          )}
        </div>
      </main>

      {/* Initial 3-2-1 Ready Overlay */}
      {phase === "ready" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/75 backdrop-blur-md">
          <div className="text-center px-8 py-10 rounded-3xl border border-cyan-400/30 bg-slate-900/90 shadow-2xl max-w-md w-[90%]">
            <div className="text-xs font-bold tracking-widest uppercase text-cyan-300 mb-3">
              {feedbackMode === "reversal_pad"
                ? "准备就绪 · 听口令按对应左/右侧"
                : feedbackMode === "voice_tap"
                  ? "正在校准环境底噪 · 握好手中物品"
                  : "准备就绪 · 握好手中物品"}
            </div>
            <div
              key={readyCount}
              className="text-8xl font-black tabular-nums text-transparent bg-clip-text bg-gradient-to-b from-white via-cyan-300 to-sky-500 ui-cue-pop"
            >
              {readyCount}
            </div>
            <div className="mt-5 flex items-center justify-center gap-4 text-sm font-semibold">
              <span className="text-cyan-300">左手：{plan.item_a}</span>
              <span className="text-slate-600">|</span>
              <span className="text-orange-300">右手：{plan.item_b}</span>
            </div>
          </div>
        </div>
      )}

      {/* Paused Overlay */}
      {phase === "paused" && (
        <div className="fixed inset-0 z-30 flex items-center justify-center bg-slate-950/70 backdrop-blur-md">
          <div className="text-center px-10 py-8 rounded-3xl border border-slate-700/80 bg-slate-900/95 shadow-2xl space-y-5">
            <h3 className="text-2xl font-extrabold text-white">训练已暂停</h3>
            <p className="text-xs text-slate-400">
              当前手持：左手「{currentLeftItem}」 / 右手「{currentRightItem}」
            </p>
            <div className="flex items-center justify-center gap-3">
              <PushButton variant="cyan" size="md" onClick={togglePause}>
                <Play className="w-4 h-4 fill-current" />
                <span>继续训练 (Space)</span>
              </PushButton>
              <PushButton variant="rose" size="md" onClick={handleAbort}>
                <span>结束并结算</span>
              </PushButton>
            </div>
          </div>
        </div>
      )}

      {/* 5-Second Hand-Swap Countdown Overlay */}
      <CountdownOverlay
        visible={phase === "swapping"}
        secondsRemaining={swapWaitingSpeech ? plan.swap_countdown_sec : swapSecondsRemaining}
        totalCountdownSec={plan.swap_countdown_sec}
        progress={swapWaitingSpeech ? 0 : swapProgress}
        nextLeftItem={nextLeftItem}
        nextRightItem={nextRightItem}
      />
    </div>
  );
};
