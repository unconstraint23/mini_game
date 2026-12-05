import React from "react";
import {
  Activity,
  BarChart3,
  Crown,
  Eye,
  Grid2x2,
  Palette,
  Sparkles,
  Timer,
  Zap,
} from "lucide-react";
import type { AppView, HealthResponse, StatsOverview } from "../types/game";
import { useI18n } from "../services/i18n";

interface MobileNavProps {
  activeView: AppView;
  onSelectView: (view: AppView) => void;
  health: HealthResponse | null;
  stats: StatsOverview | null;
  isPro: boolean;
  onOpenPro: () => void;
}

export const MobileTopBar: React.FC<MobileNavProps> = ({
  activeView,
  onSelectView,
  health,
  isPro,
  onOpenPro,
}) => {
  const { isEn, onToggleLocale } = useI18n();

  return (
    <header className="md:hidden shrink-0 safe-top px-3 pb-2.5 border-b border-slate-800/80 bg-[#090F1E]/95 backdrop-blur-xl flex items-center justify-between gap-1.5 z-20 select-none">
      <div className="flex items-center gap-2 min-w-0">
        <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-cyan-400 via-sky-500 to-orange-500 p-[1.5px] shrink-0">
          <div className="w-full h-full rounded-[10.5px] bg-slate-950 flex items-center justify-center">
            <Sparkles className="w-4 h-4 text-cyan-300" />
          </div>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1">
            <span className="text-sm font-extrabold text-white tracking-tight truncate">
              NeuroPulse
            </span>
            <span
              className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                health ? "bg-emerald-400 shadow-[0_0_6px_#34d399]" : "bg-amber-400 animate-pulse"
              }`}
            />
          </div>
          <div className="text-[10px] text-slate-400 truncate">
            {isEn ? "4D Reflex Lab" : "四维神经反应"}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0">
        <button
          type="button"
          onClick={() => onSelectView("workout")}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold transition-colors cursor-pointer ${
            activeView === "workout"
              ? "bg-amber-500/20 border-amber-400/55 text-amber-200"
              : "bg-slate-900/90 border-slate-800 text-amber-300"
          }`}
        >
          <Zap className="w-3 h-3" />
          <span>{isEn ? "5m" : "5m特训"}</span>
        </button>

        <button
          type="button"
          onClick={onOpenPro}
          className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-bold cursor-pointer ${
            isPro
              ? "bg-amber-500/20 border-amber-400/50 text-amber-200"
              : "bg-slate-900/90 border-amber-500/35 text-amber-300"
          }`}
          title="NeuroPulse Pro"
        >
          <Crown className="w-3 h-3" />
          <span>{isPro ? "PRO" : isEn ? "Pro" : "会员"}</span>
        </button>

        <button
          type="button"
          onClick={onToggleLocale}
          className="rounded-full bg-slate-900/90 border border-slate-800 px-2 py-1 text-[11px] font-bold text-cyan-200 cursor-pointer"
          title={isEn ? "切换中文" : "Switch to English"}
        >
          {isEn ? "EN" : "中"}
        </button>

        <button
          type="button"
          onClick={() => onSelectView("scenes")}
          className={`inline-flex items-center rounded-full border p-1.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            activeView === "scenes"
              ? "bg-cyan-500/20 border-cyan-400/50 text-cyan-200"
              : "bg-slate-900/90 border-slate-800 text-slate-300"
          }`}
          title={isEn ? "Training Hub" : "训练场景库"}
        >
          <Grid2x2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </header>
  );
};

export const MobileBottomNav: React.FC<{
  activeView: AppView;
  onSelectView: (view: AppView) => void;
}> = ({ activeView, onSelectView }) => {
  const { isEn } = useI18n();

  const tabs: { id: AppView; label: string; icon: React.ReactNode; activeColor: string }[] = [
    {
      id: "scene1",
      label: isEn ? "Switch" : "双物",
      icon: <Activity className="w-5 h-5" />,
      activeColor: "text-cyan-300 bg-cyan-500/15 border-cyan-400/35",
    },
    {
      id: "scene2",
      label: isEn ? "Stroop" : "色词",
      icon: <Palette className="w-5 h-5" />,
      activeColor: "text-fuchsia-300 bg-fuchsia-500/15 border-fuchsia-400/35",
    },
    {
      id: "scene3",
      label: isEn ? "3D MOT" : "3D追踪",
      icon: <Eye className="w-5 h-5" />,
      activeColor: "text-sky-300 bg-sky-500/15 border-sky-400/35",
    },
    {
      id: "scene4",
      label: isEn ? "Stop" : "急停",
      icon: <Timer className="w-5 h-5" />,
      activeColor: "text-amber-300 bg-amber-500/15 border-amber-400/35",
    },
    {
      id: "history",
      label: isEn ? "Radar" : "雷达",
      icon: <BarChart3 className="w-5 h-5" />,
      activeColor: "text-emerald-300 bg-emerald-500/15 border-emerald-400/35",
    },
  ];

  return (
    <nav className="md:hidden fixed bottom-0 left-0 right-0 z-30 border-t border-slate-800/90 bg-[#080E1D]/95 backdrop-blur-xl px-2 pt-1.5 safe-bottom select-none">
      <div className="grid grid-cols-5 gap-1">
        {tabs.map((tab) => {
          const active = activeView === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onSelectView(tab.id)}
              className={`flex flex-col items-center justify-center gap-0.5 py-1.5 rounded-2xl border transition-all duration-150 cursor-pointer ${
                active
                  ? tab.activeColor
                  : "border-transparent text-slate-400 active:scale-95"
              }`}
            >
              {tab.icon}
              <span className="text-[10px] font-bold leading-none mt-0.5">{tab.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
};
