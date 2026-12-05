import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Check,
  Copy,
  Crown,
  Download,
  Share2,
  Sparkles,
  X,
} from "lucide-react";
import type {
  AppLocale,
  RadarScores,
  SceneId,
  TrainingSession,
  UserProfile,
} from "../types/game";
import { formatRankLabel, getSceneTitleI18n } from "../services/i18n";
import { encodeQrMatrix } from "../services/qrCode";
import { PushButton } from "../components/uiverse/UiverseControls";

const SHARE_URL = "https://unconstraint23.github.io/mini_game/";

interface SharePosterModalProps {
  open: boolean;
  session: TrainingSession | null;
  profile: UserProfile;
  radar?: RadarScores;
  locale: AppLocale;
  onClose: () => void;
  onRequestPro: () => void;
}

type PosterTheme = "cyber" | "royal_gold";

function computePercentile(score: number, avgRtMs: number): number {
  const base = Math.min(98, Math.max(42, Math.round(score * 0.88 + 8)));
  if (avgRtMs > 0 && avgRtMs < 320) {
    return Math.min(99, base + 4);
  }
  return base;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export const SharePosterModal: React.FC<SharePosterModalProps> = ({
  open,
  session,
  profile,
  radar,
  locale,
  onClose,
  onRequestPro,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [theme, setTheme] = useState<PosterTheme>(profile.is_pro ? "royal_gold" : "cyber");
  const [copied, setCopied] = useState(false);
  const [sharing, setSharing] = useState(false);

  const isEn = locale === "en";

  useEffect(() => {
    if (profile.is_pro) {
      setTheme("royal_gold");
    } else if (theme === "royal_gold") {
      setTheme("cyber");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile.is_pro, open]);

  const renderPoster = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const W = 1080;
    const H = 1440;
    canvas.width = W;
    canvas.height = H;

    const isGold = theme === "royal_gold" && profile.is_pro;
    const score = session?.focus_score ?? radar?.overall_score ?? 88;
    const extra = (session?.extra_metrics || {}) as Record<string, number | string | boolean>;
    const avgRt = Number(extra.avg_reaction_ms ?? profile.baseline_rt_ms ?? 0);
    const accPct =
      typeof extra.accuracy_pct === "number"
        ? extra.accuracy_pct
        : profile.baseline_stroop_acc ?? 92;
    const percentile = computePercentile(score, avgRt);

    const sceneTitle = session
      ? getSceneTitleI18n(session.scene_id as SceneId, locale).title
      : isEn
        ? "4D Neural Agility Assessment"
        : "四维神经敏捷度综合档案";

    // 1. Background Gradient
    const bgGrad = ctx.createLinearGradient(0, 0, W, H);
    if (isGold) {
      bgGrad.addColorStop(0, "#100D06");
      bgGrad.addColorStop(0.5, "#191308");
      bgGrad.addColorStop(1, "#090806");
    } else {
      bgGrad.addColorStop(0, "#050914");
      bgGrad.addColorStop(0.5, "#0B162C");
      bgGrad.addColorStop(1, "#070B16");
    }
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, W, H);

    // Ambient radial glow
    const glow = ctx.createRadialGradient(W * 0.5, 430, 40, W * 0.5, 430, 520);
    if (isGold) {
      glow.addColorStop(0, "rgba(251, 191, 36, 0.24)");
      glow.addColorStop(1, "rgba(251, 191, 36, 0)");
    } else {
      glow.addColorStop(0, "rgba(34, 211, 238, 0.25)");
      glow.addColorStop(1, "rgba(217, 70, 239, 0)");
    }
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, H);

    // Subtle cyber grid lines
    ctx.strokeStyle = isGold ? "rgba(251, 191, 36, 0.05)" : "rgba(56, 189, 248, 0.05)";
    ctx.lineWidth = 1;
    for (let x = 60; x < W; x += 60) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, H);
      ctx.stroke();
    }
    for (let y = 60; y < H; y += 60) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(W, y);
      ctx.stroke();
    }

    // Outer Frame Card
    drawRoundedRect(ctx, 56, 56, W - 112, H - 112, 48);
    ctx.fillStyle = isGold ? "rgba(20, 16, 10, 0.78)" : "rgba(9, 15, 30, 0.78)";
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = isGold ? "rgba(251, 191, 36, 0.55)" : "rgba(34, 211, 238, 0.42)";
    ctx.stroke();

    // Header Brand + Tier Pill
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 44px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText("NeuroPulse", 112, 148);

    ctx.fillStyle = isGold ? "#FCD34D" : "#67E8F9";
    ctx.font = "600 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(
      isEn ? "NEURAL REFLEX & FOCUS LAB" : "灵动反应 · 四维专注力实验室",
      112,
      188
    );

    // Pro / Rank Badge top right
    const badgeText = isGold
      ? "★ PRO MASTER EDITION"
      : formatRankLabel(profile.rank_tier, locale);
    ctx.font = "800 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    const bw = ctx.measureText(badgeText).width + 52;
    drawRoundedRect(ctx, W - 112 - bw, 110, bw, 56, 28);
    ctx.fillStyle = isGold ? "rgba(245, 158, 11, 0.22)" : "rgba(34, 211, 238, 0.16)";
    ctx.fill();
    ctx.strokeStyle = isGold ? "#FBBF24" : "#22D3EE";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = isGold ? "#FDE68A" : "#A5F3FC";
    ctx.fillText(badgeText, W - 112 - bw + 26, 147);

    // Scene Title
    ctx.textAlign = "center";
    ctx.fillStyle = "#94A3B8";
    ctx.font = "700 28px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(sceneTitle, W / 2, 280);

    // Giant Center Score Ring
    const ringCx = W / 2;
    const ringCy = 490;
    const ringR = 152;

    ctx.beginPath();
    ctx.arc(ringCx, ringCy, ringR, 0, Math.PI * 2);
    ctx.lineWidth = 20;
    ctx.strokeStyle = "rgba(148, 163, 184, 0.14)";
    ctx.stroke();

    ctx.beginPath();
    const endAngle = -Math.PI / 2 + (Math.min(100, Math.max(10, score)) / 100) * Math.PI * 2;
    ctx.arc(ringCx, ringCy, ringR, -Math.PI / 2, endAngle);
    ctx.lineWidth = 20;
    ctx.lineCap = "round";
    ctx.strokeStyle = isGold ? "#FBBF24" : "#22D3EE";
    ctx.stroke();

    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 124px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(String(score), ringCx, ringCy + 34);

    ctx.fillStyle = isGold ? "#FDE68A" : "#67E8F9";
    ctx.font = "700 24px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(isEn ? "FOCUS SCORE / 100" : "本次专注评分", ringCx, ringCy + 82);

    // Percentile Highlight Banner
    const pctBanner = isEn
      ? `⚡ Outperformed ${percentile}% of Challengers`
      : `⚡ 神经反应速度超越 ${percentile}% 挑战者`;
    ctx.font = "800 32px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    const pbW = ctx.measureText(pctBanner).width + 80;
    drawRoundedRect(ctx, (W - pbW) / 2, 692, pbW, 68, 34);
    ctx.fillStyle = isGold ? "rgba(245, 158, 11, 0.2)" : "rgba(16, 185, 129, 0.18)";
    ctx.fill();
    ctx.strokeStyle = isGold ? "rgba(251, 191, 36, 0.6)" : "rgba(52, 211, 153, 0.55)";
    ctx.lineWidth = 2;
    ctx.stroke();
    ctx.fillStyle = isGold ? "#FEF08A" : "#6EE7B7";
    ctx.fillText(pctBanner, W / 2, 738);

    // 3 Metric Cards Row
    const metrics = [
      {
        label: isEn ? "AVG REACTION" : "平均神经反应",
        value: avgRt > 0 ? `${avgRt} ms` : `${score >= 85 ? "238" : "285"} ms`,
        color: "#38BDF8",
      },
      {
        label: isEn ? "PRECISION" : "精准控制率",
        value: `${accPct}%`,
        color: "#34D399",
      },
      {
        label: isEn ? "RANK TIER" : "当前定级段位",
        value: formatRankLabel(profile.rank_tier, locale).split("·")[0].trim(),
        color: "#FBBF24",
      },
    ];

    const cardW = 264;
    const gap = 32;
    const startX = (W - (cardW * 3 + gap * 2)) / 2;
    metrics.forEach((m, idx) => {
      const cx = startX + idx * (cardW + gap);
      const cy = 810;
      drawRoundedRect(ctx, cx, cy, cardW, 168, 28);
      ctx.fillStyle = "rgba(15, 23, 42, 0.85)";
      ctx.fill();
      ctx.strokeStyle = "rgba(148, 163, 184, 0.2)";
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = m.color;
      ctx.font = "900 48px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText(m.value, cx + cardW / 2, cy + 88);

      ctx.fillStyle = "#94A3B8";
      ctx.font = "600 22px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText(m.label, cx + cardW / 2, cy + 134);
    });

    // Bottom QR Call-To-Action Strip
    drawRoundedRect(ctx, 112, 1040, W - 224, 280, 36);
    ctx.fillStyle = "rgba(2, 6, 23, 0.88)";
    ctx.fill();
    ctx.strokeStyle = isGold ? "rgba(251, 191, 36, 0.4)" : "rgba(56, 189, 248, 0.3)";
    ctx.lineWidth = 2;
    ctx.stroke();

    const qrPadSize = 216;
    const qrX = W - 112 - qrPadSize - 32;
    const qrY = 1072;
    const textMaxW = qrX - 180;

    ctx.textAlign = "left";
    ctx.fillStyle = "#FFFFFF";
    ctx.font = "900 34px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(
      isEn ? "Scan to Beat My Reflex!" : "扫码免费挑战我的反应速度！",
      156,
      1128,
      textMaxW
    );

    ctx.fillStyle = "#94A3B8";
    ctx.font = "500 22px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
    ctx.fillText(
      isEn
        ? "5-Min 4D Brain Workout · iOS / Android / PC"
        : "每天 5 分钟激活四维反应力 · 手机电脑免装即玩",
      156,
      1178,
      textMaxW
    );

    ctx.fillStyle = isGold ? "#FBBF24" : "#38BDF8";
    ctx.font = "600 22px monospace";
    ctx.fillText("unconstraint23.github.io/mini_game", 156, 1234, textMaxW);

    if (!profile.is_pro) {
      ctx.fillStyle = "rgba(148, 163, 184, 0.55)";
      ctx.font = "500 18px -apple-system, BlinkMacSystemFont, 'PingFang SC', sans-serif";
      ctx.fillText("Generated by NeuroPulse Free Edition", 156, 1280, textMaxW);
    }

    // Draw Real Scannable QR Code on crisp white pad
    const qrMatrix = encodeQrMatrix(SHARE_URL);
    drawRoundedRect(ctx, qrX, qrY, qrPadSize, qrPadSize, 20);
    ctx.fillStyle = "#FFFFFF";
    ctx.fill();

    const n = qrMatrix.length;
    const quiet = 16;
    const cell = (qrPadSize - quiet * 2) / n;
    ctx.fillStyle = "#090F1E";
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (qrMatrix[r][c]) {
          ctx.fillRect(
            qrX + quiet + c * cell,
            qrY + quiet + r * cell,
            Math.ceil(cell),
            Math.ceil(cell)
          );
        }
      }
    }
  }, [isEn, locale, profile.baseline_rt_ms, profile.baseline_stroop_acc, profile.is_pro, profile.rank_tier, radar?.overall_score, session, theme]);

  useEffect(() => {
    if (open) {
      renderPoster();
    }
  }, [open, renderPoster]);

  if (!open) return null;

  const score = session?.focus_score ?? radar?.overall_score ?? 88;
  const challengeText = isEn
    ? `I just scored ${score}/100 (${formatRankLabel(profile.rank_tier, "en")}) in NeuroPulse! Can you beat my reflex speed? Try free: ${SHARE_URL}`
    : `我在 NeuroPulse 灵动反应训练拿下了 ${score} 分（段位：${profile.rank_tier}）！敢来测测你的毫秒级神经反应吗？免安装直接玩：${SHARE_URL}`;

  const handleDownloadPng = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const url = canvas.toDataURL("image/png");
    const a = document.createElement("a");
    a.href = url;
    a.download = `NeuroPulse-Score-${score}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  };

  const handleNativeShare = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setSharing(true);
    try {
      const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, "image/png"));
      if (blob && navigator.share) {
        const file = new File([blob], `neuropulse-${score}.png`, { type: "image/png" });
        const canShareFiles = navigator.canShare?.({ files: [file] }) ?? false;
        if (canShareFiles) {
          await navigator.share({
            title: "NeuroPulse Challenge",
            text: challengeText,
            files: [file],
          });
          return;
        }
        await navigator.share({
          title: "NeuroPulse Challenge",
          text: challengeText,
          url: SHARE_URL,
        });
        return;
      }
      handleDownloadPng();
    } catch {
      // user cancelled share sheet
    } finally {
      setSharing(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(challengeText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2200);
    } catch {
      // ignore
    }
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-slate-950/88 backdrop-blur-xl p-3.5 sm:p-5 overflow-y-auto">
      <div className="relative w-full max-w-md rounded-3xl border border-cyan-400/35 bg-slate-900/95 p-4 sm:p-5 shadow-2xl my-auto space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-extrabold text-white">
            <Sparkles className="w-4 h-4 text-cyan-300" />
            <span>{isEn ? "Share Challenge Poster" : "生成高颜值战绩海报"}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-800 text-slate-300 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Theme Switcher */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => setTheme("cyber")}
            className={`py-2 px-3 rounded-xl text-xs font-bold border transition cursor-pointer ${
              theme === "cyber"
                ? "bg-cyan-500/20 border-cyan-400 text-cyan-200"
                : "bg-slate-950 border-slate-800 text-slate-400"
            }`}
          >
            ⚡ {isEn ? "Cyber Neon" : "赛博极光主题"}
          </button>
          <button
            type="button"
            onClick={() => {
              if (!profile.is_pro) {
                onRequestPro();
                return;
              }
              setTheme("royal_gold");
            }}
            className={`py-2 px-3 rounded-xl text-xs font-bold border transition flex items-center justify-center gap-1 cursor-pointer ${
              theme === "royal_gold" && profile.is_pro
                ? "bg-amber-500/20 border-amber-400 text-amber-200"
                : "bg-slate-950 border-slate-800 text-amber-300/80 hover:border-amber-400/50"
            }`}
          >
            <Crown className="w-3.5 h-3.5" />
            <span>{isEn ? "Royal Gold (Pro)" : "黑金尊享无水印 (Pro)"}</span>
          </button>
        </div>

        {/* Live Poster Canvas Preview */}
        <div className="flex justify-center bg-slate-950/90 rounded-2xl p-2.5 border border-slate-800">
          <canvas
            ref={canvasRef}
            className="w-full max-w-[290px] aspect-[3/4] rounded-xl shadow-xl"
          />
        </div>

        {/* Action Buttons */}
        <div className="grid grid-cols-2 gap-2.5">
          <PushButton variant="cyan" size="md" onClick={handleDownloadPng} className="justify-center">
            <Download className="w-4 h-4" />
            <span>{isEn ? "Save PNG" : "保存高清海报"}</span>
          </PushButton>
          <PushButton
            variant="amber"
            size="md"
            disabled={sharing}
            onClick={() => void handleNativeShare()}
            className="justify-center"
          >
            <Share2 className="w-4 h-4" />
            <span>{isEn ? "Share Now" : "一键转发好友"}</span>
          </PushButton>
        </div>

        <button
          type="button"
          onClick={() => void handleCopyText()}
          className="w-full py-2.5 rounded-xl bg-slate-950 border border-slate-800 hover:border-cyan-400/40 text-xs font-semibold text-slate-300 hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer"
        >
          {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
          <span>
            {copied
              ? isEn
                ? "Copied challenge text & link!"
                : "已复制挑战文案与体验链接！"
              : isEn
                ? "Copy Challenge Text & Link"
                : "复制小红书/微信挑战口令与链接"}
          </span>
        </button>
      </div>
    </div>
  );
};
