import React, { useRef, useState } from "react";
import {
  ArrowLeftRight,
  Bell,
  Calendar,
  Clock,
  Download,
  EyeOff,
  Flame,
  Play,
  Radar,
  Share2,
  Trash2,
  TrendingUp,
  Upload,
  Zap,
} from "lucide-react";
import {
  SCENE_META,
  type AppView,
  type SceneId,
  type StatsOverview,
  type TrainingSession,
  type UserProfile,
  type UserSettings,
} from "../types/game";
import { GlowToggle, TactileCard } from "../components/uiverse/UiverseControls";
import { formatRankLabel, useI18n } from "../services/i18n";

interface HistoryViewProps {
  stats: StatsOverview | null;
  profile: UserProfile;
  settings: UserSettings;
  sessions: TrainingSession[];
  onReplayConfig: (session: TrainingSession) => void;
  onJumpScene: (view: AppView) => void;
  onDeleteSession: (sessionId: number) => Promise<void>;
  onExportBackup: () => Promise<void>;
  onImportBackup: (fileText: string) => Promise<void>;
  onUpdateReminder: (enabled: boolean, timeHHMM: string) => void;
  onShareRadarPoster: () => void;
}

function formatDuration(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  if (m === 0) return `${s}秒`;
  return s === 0 ? `${m}分钟` : `${m}分${s}秒`;
}

function formatDateTime(iso: string): string {
  try {
    const d = new Date(iso);
    return d.toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return iso;
  }
}

function sceneIdToView(sceneId: string): AppView {
  if (sceneId === "scene_2_stroop") return "scene2";
  if (sceneId === "scene_3_mot_3d") return "scene3";
  if (sceneId === "scene_4_gonogo") return "scene4";
  return "scene1";
}

/** Pure SVG 4D Capability Radar Chart */
const RadarSvgChart: React.FC<{
  a: number;
  b: number;
  c: number;
  d: number;
  grade: string;
  overall: number;
}> = ({ a, b, c, d, grade, overall }) => {
  const cx = 130;
  const cy = 125;
  const R = 78;

  // Top (Auditory), Right (Inhibition), Bottom (Tracking), Left (Stop Control)
  const pt = (angleDeg: number, val: number) => {
    const rad = ((angleDeg - 90) * Math.PI) / 180;
    const dist = (Math.max(10, Math.min(100, val)) / 100) * R;
    return `${(cx + Math.cos(rad) * dist).toFixed(1)},${(cy + Math.sin(rad) * dist).toFixed(1)}`;
  };

  const rings = [25, 50, 75, 100];
  const polyPoints = [pt(0, a), pt(90, b), pt(180, c), pt(270, d)].join(" ");

  return (
    <div className="flex flex-col sm:flex-row items-center justify-around gap-4">
      <svg viewBox="0 0 260 250" className="w-56 h-52 shrink-0 overflow-visible">
        {rings.map((pct) => {
          const ringPoly = [pt(0, pct), pt(90, pct), pt(180, pct), pt(270, pct)].join(" ");
          return (
            <polygon
              key={pct}
              points={ringPoly}
              fill="none"
              stroke="rgba(148,163,184,0.18)"
              strokeWidth="1"
            />
          );
        })}
        <line x1={cx} y1={cy - R} x2={cx} y2={cy + R} stroke="rgba(148,163,184,0.2)" />
        <line x1={cx - R} y1={cy} x2={cx + R} y2={cy} stroke="rgba(148,163,184,0.2)" />

        <polygon
          points={polyPoints}
          fill="rgba(34, 211, 238, 0.24)"
          stroke="#22d3ee"
          strokeWidth="2.5"
        />

        {[
          { deg: 0, val: a },
          { deg: 90, val: b },
          { deg: 180, val: c },
          { deg: 270, val: d },
        ].map((item, idx) => {
          const [px, py] = pt(item.deg, item.val).split(",");
          return <circle key={idx} cx={px} cy={py} r="4" fill="#fbbf24" stroke="#0f172a" strokeWidth="1.5" />;
        })}

        <text x={cx} y={24} textAnchor="middle" className="fill-cyan-300 text-[11px] font-bold">
          听觉切换 {a}
        </text>
        <text x={cx + R + 12} y={cy + 4} textAnchor="start" className="fill-fuchsia-300 text-[11px] font-bold">
          抗干扰 {b}
        </text>
        <text x={cx} y={cy + R + 20} textAnchor="middle" className="fill-sky-300 text-[11px] font-bold">
          空间追踪 {c}
        </text>
        <text x={cx - R - 12} y={cy + 4} textAnchor="end" className="fill-amber-300 text-[11px] font-bold">
          急停 {d}
        </text>
      </svg>

      <div className="space-y-2.5 text-center sm:text-left">
        <div className="inline-flex items-baseline gap-2 px-4 py-2 rounded-2xl bg-slate-950 border border-cyan-400/30">
          <span className="text-xs text-slate-400">四维综合评级</span>
          <span className="text-3xl font-black text-amber-300">{grade}</span>
          <span className="text-sm font-bold text-cyan-300 tabular-nums">({overall}分)</span>
        </div>
        <p className="text-xs text-slate-400 max-w-xs leading-relaxed">
          综合最近各场景表现与基准速度加权计算。坚持每日 5 分钟组合课表可均衡拉升短板维度。
        </p>
      </div>
    </div>
  );
};

export const HistoryView: React.FC<HistoryViewProps> = ({
  stats,
  profile,
  settings,
  sessions,
  onReplayConfig,
  onJumpScene,
  onDeleteSession,
  onExportBackup,
  onImportBackup,
  onUpdateReminder,
  onShareRadarPoster,
}) => {
  const { locale, isEn } = useI18n();
  const [filterScene, setFilterScene] = useState<"all" | SceneId>("all");
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const filteredSessions =
    filterScene === "all"
      ? sessions
      : sessions.filter((s) => s.scene_id === filterScene);

  const maxDaySec = Math.max(
    60,
    ...(stats?.recent_7_days.map((d) => d.duration_sec) ?? [60])
  );

  // Last 14 sessions chronological focus score & RT trend
  const trendSessions = [...sessions].slice(0, 14).reverse();

  const radar = stats?.radar ?? {
    auditory_agility: 55,
    impulse_inhibition: 55,
    spatial_tracking: 55,
    stop_control: 55,
    overall_score: 55,
    grade: "B" as const,
  };

  const handleFilePicked = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    const text = await file.text();
    await onImportBackup(text);
  };

  return (
    <div className="h-full w-full overflow-y-auto px-4 sm:px-7 pt-4 sm:pt-7 pb-24 md:pb-10">
      <div className="mx-auto max-w-5xl space-y-5 sm:space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-2xl font-extrabold text-white tracking-tight">
              {isEn ? "4D Neural Radar & Focus Archive" : "神经成长雷达与专注档案"}
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              {isEn
                ? `Rank: ${formatRankLabel(profile.rank_tier, locale)} · Durable offline storage & JSON migration`
                : `段位：${profile.rank_tier} · 本地持久化防丢保护已开启，支持跨设备备份迁移`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onShareRadarPoster}
              className="ui-chip text-emerald-200 border-emerald-400/45 bg-emerald-500/15"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span>{isEn ? "Share Poster" : "晒战绩海报"}</span>
            </button>
            <button
              type="button"
              onClick={() => void onExportBackup()}
              className="ui-chip text-cyan-200 border-cyan-500/35"
            >
              <Download className="w-3.5 h-3.5" />
              <span>{isEn ? "Export (.json)" : "导出备份 (.json)"}</span>
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="ui-chip text-amber-200 border-amber-500/35"
            >
              <Upload className="w-3.5 h-3.5" />
              <span>{isEn ? "Import" : "导入恢复"}</span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={(e) => void handleFilePicked(e)}
              className="hidden"
            />
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <TactileCard className="p-4">
            <div className="flex items-center gap-2 text-xs text-amber-300 font-semibold">
              <Flame className="w-4 h-4" />
              <span>连续专注天数</span>
            </div>
            <div className="mt-2 text-3xl font-black text-white tabular-nums">
              {stats?.streak_days ?? 0}
              <span className="text-xs font-normal text-slate-400 ml-1">天</span>
            </div>
          </TactileCard>

          <TactileCard className="p-4">
            <div className="flex items-center gap-2 text-xs text-cyan-300 font-semibold">
              <Clock className="w-4 h-4" />
              <span>累计专注时长</span>
            </div>
            <div className="mt-2 text-3xl font-black text-white tabular-nums">
              {Math.round((stats?.total_focus_sec ?? 0) / 60)}
              <span className="text-xs font-normal text-slate-400 ml-1">分钟</span>
            </div>
          </TactileCard>

          <TactileCard className="p-4">
            <div className="flex items-center gap-2 text-xs text-emerald-300 font-semibold">
              <Zap className="w-4 h-4" />
              <span>累计训练事件</span>
            </div>
            <div className="mt-2 text-3xl font-black text-white tabular-nums">
              {stats?.total_cues ?? 0}
              <span className="text-xs font-normal text-slate-400 ml-1">次</span>
            </div>
          </TactileCard>

          <TactileCard className="p-4">
            <div className="flex items-center gap-2 text-xs text-orange-300 font-semibold">
              <ArrowLeftRight className="w-4 h-4" />
              <span>总计完成训练</span>
            </div>
            <div className="mt-2 text-3xl font-black text-white tabular-nums">
              {stats?.total_sessions ?? 0}
              <span className="text-xs font-normal text-slate-400 ml-1">局</span>
            </div>
          </TactileCard>
        </div>

        {/* 4D Capability Radar + 14-Session Trend Line */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
          <TactileCard className="p-5 sm:p-6">
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <Radar className="w-4 h-4 text-cyan-300" />
                <h3 className="text-sm font-bold text-white">四维神经能力雷达</h3>
              </div>
              <span className="text-[11px] text-slate-400">
                Lv.{profile.adaptive_levels.scene_1_dual_object}/
                {profile.adaptive_levels.scene_2_stroop}/
                {profile.adaptive_levels.scene_3_mot_3d}/
                {profile.adaptive_levels.scene_4_gonogo}
              </span>
            </div>
            <RadarSvgChart
              a={radar.auditory_agility}
              b={radar.impulse_inhibition}
              c={radar.spatial_tracking}
              d={radar.stop_control}
              grade={radar.grade}
              overall={radar.overall_score}
            />
          </TactileCard>

          <TactileCard className="p-5 sm:p-6 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between mb-3">
                <div className="flex items-center gap-2">
                  <TrendingUp className="w-4 h-4 text-emerald-300" />
                  <h3 className="text-sm font-bold text-white">近 14 局专注评分成长曲线</h3>
                </div>
                <span className="text-xs text-slate-400">
                  {trendSessions.length > 0 ? `共 ${trendSessions.length} 个采样点` : "完成首训后生成曲线"}
                </span>
              </div>

              {trendSessions.length < 2 ? (
                <div className="h-36 flex items-center justify-center text-xs text-slate-500 border border-dashed border-slate-800 rounded-2xl">
                  完成至少 2 局训练后自动绘制个人神经提速趋势线
                </div>
              ) : (
                <svg viewBox="0 0 320 130" className="w-full h-36 overflow-visible">
                  {[25, 50, 75, 100].map((val) => {
                    const y = 115 - (val / 100) * 95;
                    return (
                      <line
                        key={val}
                        x1={10}
                        y1={y}
                        x2={310}
                        y2={y}
                        stroke="rgba(148,163,184,0.14)"
                        strokeDasharray="3 3"
                      />
                    );
                  })}
                  <polyline
                    fill="none"
                    stroke="#34d399"
                    strokeWidth="2.5"
                    points={trendSessions
                      .map((s, idx) => {
                        const x =
                          16 +
                          (idx / Math.max(1, trendSessions.length - 1)) * 288;
                        const y = 115 - (Math.max(10, Math.min(100, s.focus_score)) / 100) * 95;
                        return `${x.toFixed(1)},${y.toFixed(1)}`;
                      })
                      .join(" ")}
                  />
                  {trendSessions.map((s, idx) => {
                    const x =
                      16 + (idx / Math.max(1, trendSessions.length - 1)) * 288;
                    const y = 115 - (Math.max(10, Math.min(100, s.focus_score)) / 100) * 95;
                    return (
                      <circle
                        key={s.session_uid}
                        cx={x}
                        cy={y}
                        r="3.5"
                        fill="#22d3ee"
                        stroke="#0f172a"
                        strokeWidth="1.5"
                      >
                        <title>{`${s.focus_score} 分 (${formatDateTime(s.ended_at)})`}</title>
                      </circle>
                    );
                  })}
                </svg>
              )}
            </div>

            {/* Daily Local Reminder Setting */}
            <div className="pt-3 mt-3 border-t border-slate-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="flex-1 min-w-[200px]">
                <GlowToggle
                  checked={settings.daily_reminder_enabled}
                  onChange={(v) => onUpdateReminder(v, settings.daily_reminder_time)}
                  label="每日定时训练本地提醒"
                  description="离线本地定时通知，养成每日 5 分钟激活习惯"
                />
              </div>
              <div className="flex items-center gap-1.5 rounded-xl bg-slate-950 border border-slate-800 px-3 py-1.5">
                <Bell className="w-3.5 h-3.5 text-amber-300" />
                <input
                  type="time"
                  value={settings.daily_reminder_time}
                  onChange={(e) =>
                    onUpdateReminder(settings.daily_reminder_enabled, e.target.value || "20:30")
                  }
                  className="bg-transparent text-xs font-bold text-white outline-none"
                />
              </div>
            </div>
          </TactileCard>
        </div>

        {/* 7-Day Activity Chart */}
        <TactileCard className="p-5 sm:p-6">
          <div className="flex items-center justify-between mb-5">
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-cyan-300" />
              <h3 className="text-sm font-bold text-white">近 7 天专注活跃度</h3>
            </div>
            <span className="text-xs text-slate-400">
              总计 {stats?.total_sessions ?? 0} 次训练（完成 {stats?.completed_sessions ?? 0} 次）
            </span>
          </div>

          <div className="grid grid-cols-7 gap-3 items-end h-36 pt-3">
            {(stats?.recent_7_days ?? []).map((day) => {
              const pct =
                day.duration_sec > 0
                  ? Math.max(12, Math.round((day.duration_sec / maxDaySec) * 100))
                  : 5;
              const shortDate = day.date.slice(5);
              return (
                <div key={day.date} className="flex flex-col items-center h-full justify-end gap-2">
                  <div className="text-[10px] text-slate-400 tabular-nums">
                    {day.duration_sec >= 60
                      ? `${Math.round(day.duration_sec / 60)}m`
                      : day.duration_sec > 0
                        ? `${day.duration_sec}s`
                        : ""}
                  </div>
                  <div className="w-full max-w-[44px] flex-1 flex items-end">
                    <div
                      title={`${day.date}: ${day.sessions} 次训练 · ${formatDuration(day.duration_sec)} · ${day.cues} 次事件`}
                      className={`w-full rounded-t-xl transition-all duration-300 ${
                        day.duration_sec > 0
                          ? "bg-gradient-to-t from-cyan-600 via-cyan-400 to-sky-300 shadow-[0_0_16px_-4px_rgba(34,211,238,0.6)]"
                          : "bg-slate-800/70"
                      }`}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <div className="text-[11px] text-slate-500 tabular-nums">{shortDate}</div>
                </div>
              );
            })}
          </div>
        </TactileCard>

        {/* Sessions History List with Scene Filter */}
        <TactileCard className="p-5 sm:p-6">
          <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
            <h3 className="text-sm font-bold text-white">近期训练明细</h3>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: "all", label: "全部场景" },
                  { id: "scene_1_dual_object", label: "场景 1" },
                  { id: "scene_2_stroop", label: "场景 2" },
                  { id: "scene_3_mot_3d", label: "场景 3" },
                  { id: "scene_4_gonogo", label: "场景 4" },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setFilterScene(tab.id)}
                  className={`ui-chip text-xs ${filterScene === tab.id ? "ui-chip--active" : ""}`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {filteredSessions.length === 0 ? (
            <div className="py-12 text-center text-sm text-slate-500">
              当前筛选下暂无训练记录，先去开启一组「今日 5 分钟特训」吧！
            </div>
          ) : (
            <div className="space-y-2.5">
              {filteredSessions.map((s) => {
                const meta =
                  SCENE_META[s.scene_id as SceneId] ?? SCENE_META.scene_1_dual_object;
                const extra = (s.extra_metrics ?? {}) as Record<
                  string,
                  number | string | boolean
                >;

                return (
                  <div
                    key={s.session_uid || s.id}
                    className="flex flex-wrap items-center justify-between gap-4 rounded-2xl bg-slate-950/75 border border-slate-800/80 px-4 py-3.5 hover:border-cyan-500/35 transition-colors"
                  >
                    <div className="flex items-center gap-3.5 min-w-0">
                      <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-cyan-500/15 to-orange-500/15 border border-slate-700/70 flex flex-col items-center justify-center shrink-0">
                        <span className="text-sm font-black tabular-nums text-cyan-300">
                          {s.focus_score}
                        </span>
                        <span className="text-[9px] text-slate-500">评分</span>
                      </div>

                      <div className="min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${meta.badgeClass}`}
                          >
                            {meta.shortTag}
                          </span>
                          <span className="text-sm font-bold text-slate-100">
                            {s.item_a}
                            {s.scene_id === "scene_1_dual_object" ? " ⇄ " : " · "}
                            {s.item_b}
                          </span>
                          {Boolean(extra.daily_workout) && (
                            <span className="rounded-full bg-amber-500/15 border border-amber-400/30 text-amber-200 px-2 py-0.5 text-[10px]">
                              每日课表
                            </span>
                          )}
                          {s.blind_mode && s.scene_id !== "scene_3_mot_3d" && (
                            <span className="inline-flex items-center gap-1 rounded-full bg-indigo-500/20 text-indigo-300 px-2 py-0.5 text-[10px]">
                              <EyeOff className="w-2.5 h-2.5" />
                              {s.scene_id === "scene_2_stroop" ? "语音干扰" : "盲听"}
                            </span>
                          )}
                          {!s.completed && (
                            <span className="rounded-full bg-slate-800 text-slate-400 px-2 py-0.5 text-[10px]">
                              提前结束
                            </span>
                          )}
                        </div>

                        <div className="text-[11px] text-slate-400 mt-1 flex flex-wrap gap-3">
                          <span>{formatDateTime(s.ended_at)}</span>
                          <span>时长 {formatDuration(s.actual_duration_sec)}</span>
                          {s.scene_id === "scene_1_dual_object" && (
                            <>
                              <span>指令 {s.total_cues} 次</span>
                              <span>换手 {s.swap_count_completed} 次</span>
                              {typeof extra.accuracy_pct === "number" && (
                                <span>准确率 {extra.accuracy_pct}%</span>
                              )}
                              {Number(extra.avg_reaction_ms ?? 0) > 0 && (
                                <span>均速 {extra.avg_reaction_ms}ms</span>
                              )}
                            </>
                          )}
                          {s.scene_id === "scene_2_stroop" && (
                            <>
                              <span>正确率 {Number(extra.accuracy_pct ?? 0)}%</span>
                              <span>均速 {Number(extra.avg_reaction_ms ?? 0)}ms</span>
                              <span>最高连击 x{Number(extra.max_combo ?? s.swap_count_completed)}</span>
                            </>
                          )}
                          {s.scene_id === "scene_3_mot_3d" && (
                            <>
                              <span>
                                命中 {s.item_a_count}/{s.total_cues} ({Number(extra.accuracy_pct ?? 0)}%)
                              </span>
                              <span>完美轮 {Number(extra.perfect_rounds ?? s.swap_count_completed)}</span>
                            </>
                          )}
                          {s.scene_id === "scene_4_gonogo" && (
                            <>
                              <span>精准度 {Number(extra.accuracy_pct ?? 0)}%</span>
                              <span>均速 {Number(extra.avg_reaction_ms ?? 0)}ms</span>
                              <span>急停 {Number(extra.nogo_inhibits ?? s.item_b_count)} 次</span>
                            </>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {s.scene_id === "scene_1_dual_object" ? (
                        <button
                          type="button"
                          onClick={() => onReplayConfig(s)}
                          className="ui-chip text-cyan-200 border-cyan-500/30"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>复现配置</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => onJumpScene(sceneIdToView(s.scene_id))}
                          className="ui-chip text-cyan-200 border-cyan-500/30"
                        >
                          <Play className="w-3 h-3 fill-current" />
                          <span>再去练</span>
                        </button>
                      )}
                      <button
                        type="button"
                        title="删除此记录"
                        onClick={() => void onDeleteSession(s.id)}
                        className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 text-slate-500 hover:text-rose-400 hover:border-rose-500/40 flex items-center justify-center cursor-pointer transition-colors"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </TactileCard>
      </div>
    </div>
  );
};
