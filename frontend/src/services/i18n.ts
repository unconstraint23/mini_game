import React, { createContext, useContext } from "react";
import type { AppLocale, SceneId } from "../types/game";

const ITEM_PAIR_TRANSLATIONS: Array<[string, string]> = [
  ["红球", "Red Ball"],
  ["蓝球", "Blue Ball"],
  ["水杯", "Mug"],
  ["手机", "Phone"],
  ["钢笔", "Pen"],
  ["钥匙", "Keys"],
  ["左手", "Left Hand"],
  ["右手", "Right Hand"],
  ["苹果", "Apple"],
  ["橙子", "Orange"],
];

export function swapItemLanguage(text: string, targetLocale: AppLocale): string {
  const trimmed = text.trim();
  for (const [zh, en] of ITEM_PAIR_TRANSLATIONS) {
    if (targetLocale === "en" && trimmed === zh) return en;
    if (targetLocale === "zh" && trimmed.toLowerCase() === en.toLowerCase()) return zh;
  }
  return text;
}

export function formatRankLabel(rankTier: string, locale: AppLocale): string {
  if (locale === "zh") return rankTier;
  if (rankTier.startsWith("S+")) return "S+ · Grandmaster";
  if (rankTier.startsWith("S")) return "S · Hyper Reflex";
  if (rankTier.startsWith("A")) return "A · Swift Hunter";
  if (rankTier.startsWith("B")) return "B · Sharp Focus";
  return "C · Steady Spark";
}

export function getSceneTitleI18n(
  sceneId: SceneId,
  locale: AppLocale
): { shortTag: string; title: string; dimension: string } {
  if (locale === "en") {
    switch (sceneId) {
      case "scene_1_dual_object":
        return {
          shortTag: "Scene 1 · Dual Switch",
          title: "Dual-Object Auditory Switch",
          dimension: "Task Switching",
        };
      case "scene_2_stroop":
        return {
          shortTag: "Scene 2 · Stroop",
          title: "Stroop Color-Word Conflict",
          dimension: "Impulse Inhibition",
        };
      case "scene_3_mot_3d":
        return {
          shortTag: "Scene 3 · 3D MOT",
          title: "3D Multi-Object Tracking",
          dimension: "Spatial Memory",
        };
      case "scene_4_gonogo":
        return {
          shortTag: "Scene 4 · Go/No-Go",
          title: "Auditory Go / No-Go Reflex",
          dimension: "Stop Control",
        };
    }
  }
  switch (sceneId) {
    case "scene_1_dual_object":
      return {
        shortTag: "场景 1 · 双物反应",
        title: "双物听觉反应 + 换手训练",
        dimension: "听觉切换敏捷",
      };
    case "scene_2_stroop":
      return {
        shortTag: "场景 2 · Stroop",
        title: "Stroop 色词抗干扰挑战",
        dimension: "冲突冲动抑制",
      };
    case "scene_3_mot_3d":
      return {
        shortTag: "场景 3 · 3D追踪",
        title: "3D 多球视觉追踪 (MOT)",
        dimension: "空间工作记忆",
      };
    case "scene_4_gonogo":
      return {
        shortTag: "场景 4 · 急停反射",
        title: "听觉 Go / No-Go 急停反射",
        dimension: "极限急停控制",
      };
  }
}

export interface I18nContextValue {
  locale: AppLocale;
  isEn: boolean;
  onToggleLocale: () => void;
}

export const I18nContext = createContext<I18nContextValue>({
  locale: "zh",
  isEn: false,
  onToggleLocale: () => {},
});

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}

export const I18nProvider: React.FC<{
  locale: AppLocale;
  onToggleLocale: () => void;
  children: React.ReactNode;
}> = ({ locale, onToggleLocale, children }) => {
  return React.createElement(
    I18nContext.Provider,
    { value: { locale, isEn: locale === "en", onToggleLocale } },
    children
  );
};
