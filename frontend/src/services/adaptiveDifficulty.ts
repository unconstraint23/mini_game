import type {
  AdaptiveLevels,
  SceneId,
  TrainingSession,
} from "../types/game";

export interface AdaptiveAdjustmentResult {
  sceneId: SceneId;
  prevLevel: number;
  nextLevel: number;
  delta: -1 | 0 | 1;
  message: string | null;
}

export function clampLevel(lv: number): number {
  return Math.max(1, Math.min(10, Math.round(lv)));
}

export function computeInitialProfileFromBaseline(
  rtMs: number,
  stroopAccPct: number
): {
  rank_tier: string;
  adaptive_levels: AdaptiveLevels;
} {
  const fastScore = Math.max(0, Math.min(100, Math.round(132 - rtMs / 4.2)));
  const composite = Math.round(fastScore * 0.55 + stroopAccPct * 0.45);

  let baseLv = 2;
  let rank_tier = "B · 敏锐专注";
  if (composite >= 86) {
    baseLv = 5;
    rank_tier = "S · 超感大师";
  } else if (composite >= 72) {
    baseLv = 4;
    rank_tier = "A · 疾速猎手";
  } else if (composite >= 55) {
    baseLv = 3;
    rank_tier = "B · 敏锐专注";
  } else {
    baseLv = 1;
    rank_tier = "C · 稳步激活";
  }

  return {
    rank_tier,
    adaptive_levels: {
      scene_1_dual_object: baseLv,
      scene_2_stroop: stroopAccPct >= 80 ? baseLv : Math.max(1, baseLv - 1),
      scene_3_mot_3d: Math.max(1, baseLv - 1),
      scene_4_gonogo: baseLv,
    },
  };
}

export function rankTierFromLevels(levels: AdaptiveLevels): string {
  const avg =
    (levels.scene_1_dual_object +
      levels.scene_2_stroop +
      levels.scene_3_mot_3d +
      levels.scene_4_gonogo) /
    4;
  if (avg >= 7.5) return "S+ · 巅峰反射宗师";
  if (avg >= 5.5) return "S · 超感大师";
  if (avg >= 3.8) return "A · 疾速猎手";
  if (avg >= 2.2) return "B · 敏锐专注";
  return "C · 稳步激活";
}

export function getScene1AdaptiveParams(level: number) {
  const lv = clampLevel(level);
  const t = (lv - 1) / 9; // 0..1
  const min_interval_ms = Math.round(1820 - t * 1020); // 1820 -> 800
  const max_interval_ms = Math.round(2950 - t * 1550); // 2950 -> 1400
  const swap_count = lv <= 2 ? 1 : lv <= 5 ? 2 : lv <= 8 ? 3 : 4;
  const swap_countdown_sec = lv <= 1 ? 6 : lv <= 6 ? 5 : lv <= 9 ? 4 : 3;
  return {
    min_interval_ms,
    max_interval_ms,
    swap_count,
    swap_countdown_sec,
    label: `Lv.${lv} · ${lv <= 3 ? "稳健建立映射" : lv <= 6 ? "高频换手抗扰" : "极限神经突袭"}`,
  };
}

export function getScene2AdaptiveParams(level: number) {
  const lv = clampLevel(level);
  const t = (lv - 1) / 9;
  return {
    mode: (lv <= 2 ? "ink" : "mixed") as "ink" | "mixed",
    conflict_ratio: Number((0.55 + t * 0.33).toFixed(2)),
    audio_distractor: lv >= 4,
    label: `Lv.${lv} · ${lv <= 2 ? "纯看颜色巩固" : lv <= 5 ? "双规则混合切换" : "声光双重强干扰"}`,
  };
}

export function getScene3AdaptiveParams(level: number) {
  const lv = clampLevel(level);
  const ballCount = lv <= 2 ? 6 : lv <= 4 ? 7 : lv <= 6 ? 8 : lv <= 8 ? 9 : 10;
  const targetCount = lv <= 1 ? 2 : lv <= 5 ? 3 : lv <= 8 ? 4 : 5;
  const speedScale = Number((0.78 + ((lv - 1) / 9) * 0.74).toFixed(2));
  const enableOrbit = lv >= 4;
  return {
    ballCount,
    targetCount,
    speedScale,
    enableOrbit,
    label: `Lv.${lv} · ${targetCount}/${ballCount} 球 · ${speedScale}x 航速`,
  };
}

export function getScene4AdaptiveParams(level: number) {
  const lv = clampLevel(level);
  const t = (lv - 1) / 9;
  const response_window_ms = Math.round(1220 - t * 580); // 1220 -> 640ms
  const min_interval_ms = Math.round(1680 - t * 800);
  const max_interval_ms = Math.round(2650 - t * 1150);
  const nogo_ratio = Number((0.24 + t * 0.16).toFixed(2));
  return {
    response_window_ms,
    min_interval_ms,
    max_interval_ms,
    nogo_ratio,
    label: `Lv.${lv} · 窗口 ${response_window_ms}ms`,
  };
}

export function evaluateSessionLevelChange(
  sceneId: SceneId,
  currentLevel: number,
  session: TrainingSession,
  isPro = false,
  locale: "zh" | "en" = "zh"
): AdaptiveAdjustmentResult {
  const prevLevel = clampLevel(currentLevel);
  const maxAllowed = isPro ? 10 : 5;
  if (!session.completed) {
    return {
      sceneId,
      prevLevel,
      nextLevel: prevLevel,
      delta: 0,
      message: null,
    };
  }

  const extra = session.extra_metrics || {};
  const accRaw =
    typeof extra.accuracy_pct === "number"
      ? extra.accuracy_pct
      : typeof extra.hit_rate_pct === "number"
        ? extra.hit_rate_pct
        : null;

  const shouldPromote =
    accRaw !== null ? accRaw >= 92 && session.focus_score >= 82 : session.focus_score >= 92;
  const shouldDemote =
    accRaw !== null ? accRaw < 68 : session.focus_score < 58;

  if (shouldPromote && prevLevel >= maxAllowed && !isPro) {
    return {
      sceneId,
      prevLevel,
      nextLevel: prevLevel,
      delta: 0,
      message:
        locale === "en"
          ? "Reached Free cap Lv.5 — Unlock Pro for Lv.6~10 Master Tiers"
          : "已达免费版上限 Lv.5 · 解锁 Pro 可冲击 Lv.6~10 巅峰阶",
    };
  }

  if (shouldPromote && prevLevel < maxAllowed) {
    const nextLevel = prevLevel + 1;
    return {
      sceneId,
      prevLevel,
      nextLevel,
      delta: 1,
      message:
        locale === "en"
          ? `Great focus! Adaptive tier promoted to Lv.${nextLevel}`
          : `表现出色！该场景自适应难度已晋升至 Lv.${nextLevel}`,
    };
  }

  if (shouldDemote && prevLevel > 1) {
    const nextLevel = prevLevel - 1;
    return {
      sceneId,
      prevLevel,
      nextLevel,
      delta: -1,
      message:
        locale === "en"
          ? `Adjusted to Lv.${nextLevel} to keep optimal flow`
          : `已平滑回调至 Lv.${nextLevel}，保持最佳心流节奏`,
    };
  }

  return {
    sceneId,
    prevLevel,
    nextLevel: prevLevel,
    delta: 0,
    message: null,
  };
}
