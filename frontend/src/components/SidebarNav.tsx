import React from "react";
import {
  Activity,
  ArrowUpCircle,
  BarChart3,
  Cpu,
  Crown,
  Eye,
  Flame,
  FolderOpen,
  Globe,
  Grid2x2,
  Palette,
  Sparkles,
  Timer,
  Zap,
} from "lucide-react";
import type { AppUpdateInfo, AppView, HealthResponse, StatsOverview } from "../types/game";
import { useI18n } from "../services/i18n";

interface SidebarNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  disabled?: boolean;
  health: HealthResponse | null;
  stats: StatsOverview | null;
  isPro: boolean;
  onOpenPro: () => void;
  updateInfo?: AppUpdateInfo | null;
}

export const SidebarNav: React.FC<SidebarNavProps> = ({
  activeView,
  onSelectView,
  disabled = false,
  health,
  stats,
  isPro,
  onOpenPro,
  updateInfo,
}) => {
  const { isEn, onToggleLocale } = useI18n();
  const isMac =
    typeof window !== "undefined" &&
    (window.neuropulse?.platform === "darwin" ||
      navigator.platform.toLowerCase().includes("mac"));

  const sceneItems: {
    id: AppView;
    label: string;
    sub: string;
    icon: React.ReactNode;
    accent: string;
  }[] = [
    {
      id: "workout",
      label: isEn ? "5-Min Daily Workout" : "今日 5 分钟特训",
      sub: isEn ? "4-Stage Flow Circuit" : "四维串联课表 · 智能定级",
      icon: <Zap className="w-4 h-4" />,
      accent: "text-amber-300 bg-amber-400/20",
    },
    {
      id: "scene1",
      label: isEn ? "Scene 1 · Dual Switch" : "场景 1 · 双物反应",
      sub: isEn ? "Hand-Swap Reversal RT" : "换手反转测速 + 声控计时",
      icon: <Activity className="w-4 h-4" />,
      accent: "text-cyan-300 bg-cyan-400/20",
    },
    {
      id: "scene2",
      label: isEn ? "Scene 2 · Stroop" : "场景 2 · Stroop",
      sub: isEn ? "Color-Word Inhibition" : "色词抗干扰 · 冲动抑制",
      icon: <Palette className="w-4 h-4" />,
      accent: "text-fuchsia-300 bg-fuchsia-400/20",
    },
    {
      id: "scene3",
      label: isEn ? "Scene 3 · 3D MOT" : "场景 3 · 3D 追踪",
      sub: isEn ? "3D Spatial Tracking" : "Three.js 多球空间追踪",
      icon: <Eye className="w-4 h-4" />,
      accent: "text-sky-300 bg-sky-400/20",
    },
    {
      id: "scene4",
      label: isEn ? "Scene 4 · Go/No-Go" : "场景 4 · 听觉急停",
      sub: isEn ? "Auditory Stop Reflex" : "Go / No-Go 急停反射",
      icon: <Timer className="w-4 h-4" />,
      accent: "text-amber-300 bg-amber-400/20",
    },
  ];

  const toolItems: { id: AppView; label: string; sub: string; icon: React.ReactNode }[] = [
    {
      id: "scenes",
      label: isEn ? "Training Hub" : "训练场景库",
      sub: isEn ? "All 4 Cognitive Modules" : "全部模块与玩法总览",
      icon: <Grid2x2 className="w-4 h-4" />,
    },
    {
      id: "history",
      label: isEn ? "4D Radar & Archive" : "成长雷达与档案",
      sub: isEn ? "Radar · Trends · Backup" : "四维雷达 · 趋势 · 备份",
      icon: <BarChart3 className="w-4 h-4" />,
    },
  ];

  const todayMin = Math.round((stats?.today_focus_sec ?? 0) / 60);

  const handleOpenUpdate = () => {
    if (!updateInfo) return;
    const targetUrl = updateInfo.downloadUrl || updateInfo.releaseUrl;
    if (window.neuropulse?.openExternal) {
      void window.neuropulse.openExternal(targetUrl);
    } else {
      window.open(targetUrl, "_blank", "noopener,noreferrer");
    }
  };

  return (
    <aside className="hidden md:flex w-64 shrink-0 h-full flex-col border-r border-slate-800/80 bg-[#090F1E]/95 backdrop-blur-xl select-none">
      <div
        className={`ui-drag-region px-4 ${isMac ? "pt-11" : "pt-5"} pb-3.5 border-b border-slate-800/70 space-y-3`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="relative w-9 h-9 rounded-2xl bg-gradient-to-br from-cyan-400 via-sky-500 to-orange-500 p-[1.5px] shadow-[0_0_24px_-4px_rgba(34,211,238,0.6)] shrink-0">
              <div className="w-full h-full rounded-[14px] bg-slate-950 flex items-center justify-center">
                <Sparkles className="w-4 h-4 text-cyan-300" />
              </div>
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5">
                <h1 className="text-sm font-extrabold tracking-tight text-white leading-tight">
                  NeuroPulse
                </h1>
                {isPro && (
                  <span className="text-[9px] font-black px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-400/40">
                    PRO
                  </span>
                )}
              </div>
              <p className="text-[10px] text-cyan-300/80 font-medium truncate">
                {isEn ? "Reflex & Focus Studio" : "灵动反应 · 专注力工作室"}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onToggleLocale}
            title={isEn ? "切换为简体中文" : "Switch to English"}
            className="ui-no-drag inline-flex items-center gap-1 rounded-xl bg-slate-900 border border-slate-700/80 hover:border-cyan-400/50 px-2 py-1 text-[11px] font-bold text-slate-200 hover:text-cyan-300 transition cursor-pointer shrink-0"
          >
            <Globe className="w-3 h-3 text-cyan-300" />
            <span>{isEn ? "EN" : "中"}</span>
          </button>
        </div>

        {/* Pro Upgrade / Status Strip */}
        <button
          type="button"
          onClick={onOpenPro}
          className={`ui-no-drag w-full flex items-center justify-between px-3 py-1.5 rounded-xl border text-[11px] font-bold transition cursor-pointer ${
            isPro
              ? "bg-amber-500/10 border-amber-400/35 text-amber-200 hover:bg-amber-500/20"
              : "bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-amber-500/10 border-amber-400/40 text-amber-200 hover:border-amber-300"
          }`}
        >
          <span className="flex items-center gap-1.5">
            <Crown className="w-3.5 h-3.5 text-amber-300" />
            <span>
              {isPro
                ? isEn
                  ? "Pro Lifetime Active"
                  : "Pro 终身版已激活"
                : isEn
                  ? "Unlock Pro Lifetime"
                  : "升级 Pro 终身买断版"}
            </span>
          </span>
          {!isPro && (
            <span className="text-[10px] bg-amber-400/20 px-1.5 py-0.5 rounded text-amber-200">
              {isEn ? "$4.99" : "¥18"}
            </span>
          )}
        </button>
      </div>

      {/* Navigation items */}
      <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
        <div>
          <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {isEn ? "WORKOUT & SCENES" : "特训与场景"}
          </div>
          <div className="space-y-1">
            {sceneItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectView(item.id)}
                  className={`ui-no-drag w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? "bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-transparent text-white border border-cyan-400/40 shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]"
                      : "text-slate-400 border border-transparent hover:bg-slate-800/50 hover:text-slate-100"
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      active ? item.accent : "bg-slate-900/90 text-slate-400"
                    }`}
                  >
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate">{item.label}</div>
                    <div className="text-[10px] text-slate-500 truncate">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <div className="px-3 mb-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {isEn ? "HUB & ANALYTICS" : "总览与档案"}
          </div>
          <div className="space-y-1">
            {toolItems.map((item) => {
              const active = activeView === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={disabled}
                  onClick={() => onSelectView(item.id)}
                  className={`ui-no-drag w-full flex items-center gap-3 px-3 py-2.5 rounded-2xl text-left transition-all duration-200 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed ${
                    active
                      ? "bg-gradient-to-r from-cyan-500/20 via-sky-500/10 to-transparent text-white border border-cyan-400/40 shadow-[0_0_20px_-6px_rgba(34,211,238,0.4)]"
                      : "text-slate-400 border border-transparent hover:bg-slate-800/50 hover:text-slate-100"
                  }`}
                >
                  <span
                    className={`w-8 h-8 rounded-xl flex items-center justify-center shrink-0 ${
                      active ? "bg-cyan-400/20 text-cyan-300" : "bg-slate-900/90 text-slate-400"
                    }`}
                  >
                    {item.icon}
                  </span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-semibold truncate">{item.label}</div>
                    <div className="text-[10px] text-slate-500 truncate">{item.sub}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      </nav>

      {/* Streak & Engine Status Footer */}
      <div className="p-3.5 space-y-2.5 border-t border-slate-800/70">
        {updateInfo?.hasUpdate && (
          <button
            type="button"
            onClick={handleOpenUpdate}
            className="w-full flex items-center justify-between px-3 py-2 rounded-xl bg-emerald-500/15 border border-emerald-400/40 text-emerald-200 text-xs font-bold hover:bg-emerald-500/25 transition cursor-pointer"
          >
            <span className="flex items-center gap-1.5 truncate">
              <ArrowUpCircle className="w-4 h-4 shrink-0" />
              {isEn ? `New v${updateInfo.latestVersion}` : `发现新版 v${updateInfo.latestVersion}`}
            </span>
            <span className="text-[10px] underline shrink-0">
              {isEn ? "Update" : "立即更新"}
            </span>
          </button>
        )}

        <div className="rounded-2xl bg-gradient-to-br from-slate-900 to-slate-950 border border-slate-800/90 p-3.5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-amber-300 text-xs font-bold">
              <Flame className="w-4 h-4" />
              <span>{isEn ? "Focus Streak" : "连续专注"}</span>
            </div>
            <span className="text-lg font-black tabular-nums text-white">
              {stats?.streak_days ?? 0}{" "}
              <span className="text-xs font-normal text-slate-400">
                {isEn ? "d" : "天"}
              </span>
            </span>
          </div>
          <div className="mt-2 flex items-center justify-between text-[11px] text-slate-400">
            <span>
              {isEn
                ? `Today: ${stats?.today_sessions ?? 0} runs`
                : `今日已完成 ${stats?.today_sessions ?? 0} 次`}
            </span>
            <span className="text-cyan-300 font-semibold">
              {todayMin} {isEn ? "min" : "分钟"}
            </span>
          </div>
        </div>

        <div className="flex items-center justify-between px-2.5 py-2 rounded-xl bg-slate-950/75 border border-slate-800/70 text-[11px]">
          <div className="flex items-center gap-2 min-w-0">
            <span
              className={`w-2 h-2 rounded-full shrink-0 ${
                health ? "bg-emerald-400 shadow-[0_0_8px_#34d399]" : "bg-amber-400 animate-pulse"
              }`}
            />
            <Cpu className="w-3.5 h-3.5 text-slate-500 shrink-0" />
            <span className="text-slate-400 truncate">
              {health
                ? isEn
                  ? "Offline Engine Ready"
                  : "本地持久离线引擎已就绪"
                : isEn
                  ? "Initializing..."
                  : "正在初始化存储..."}
            </span>
          </div>
          {window.neuropulse?.openDataFolder && (
            <button
              type="button"
              title={isEn ? "Open Data Folder" : "打开本地数据存档目录"}
              onClick={() => void window.neuropulse?.openDataFolder()}
              className="text-slate-500 hover:text-cyan-300 transition-colors cursor-pointer"
            >
              <FolderOpen className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>
    </aside>
  );
};
