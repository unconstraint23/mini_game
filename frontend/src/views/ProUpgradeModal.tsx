import React, { useState } from "react";
import {
  CheckCircle2,
  Crown,
  KeyRound,
  Sparkles,
  X,
  Zap,
} from "lucide-react";
import type { AppLocale, UserProfile } from "../types/game";
import { generateSampleProKey, verifyProLicenseKey } from "../services/licenseService";
import { soundFx } from "../services/soundFx";
import { PushButton } from "../components/uiverse/UiverseControls";

interface ProUpgradeModalProps {
  open: boolean;
  profile: UserProfile;
  locale: AppLocale;
  onClose: () => void;
  onActivatePro: (licenseKey: string) => Promise<void>;
}

const CHECKOUT_URL = (import.meta.env.VITE_PRO_CHECKOUT_URL as string | undefined) || "";

export const ProUpgradeModal: React.FC<ProUpgradeModalProps> = ({
  open,
  profile,
  locale,
  onClose,
  onActivatePro,
}) => {
  const [keyInput, setKeyInput] = useState(profile.pro_license_key || "");
  const [error, setError] = useState("");
  const [showSandboxHint, setShowSandboxHint] = useState(false);
  const isEn = locale === "en";

  if (!open) return null;

  const benefits = isEn
    ? [
        {
          title: "Master Adaptive Tiers (Lv.6 ~ Lv.10)",
          desc: "Break past the Lv.5 Free cap for elite pro-athlete & esports reflex speeds.",
        },
        {
          title: "Royal Gold Poster & No Watermark",
          desc: "Unlock the 24K Obsidian Gold HD share card with watermark-free badge.",
        },
        {
          title: "Unlimited Custom Item Presets",
          desc: "Save unlimited training equipment pairs with instant voice synthesis.",
        },
        {
          title: "One-Time Purchase · Forever Offline",
          desc: "No subscriptions, no tracking. Lifetime access across your devices.",
        },
      ]
    : [
        {
          title: "解锁巅峰自适应难度（Lv.6 ~ Lv.10）",
          desc: "突破免费版 Lv.5 上限，冲击职业球类敏捷与电竞级极限神经反应窗口。",
        },
        {
          title: "黑金尊享战绩海报 & 去除水印",
          desc: "解锁 1080P 黑金大师限定分享卡与专属皇冠铭牌，发圈更有辨识度。",
        },
        {
          title: "无限自定义双物预设词库",
          desc: "不限数量保存球拍、哑铃、卡牌等专属训练组合。",
        },
        {
          title: "一次买断 · 永久离线买断制",
          desc: "无自动续费套路，激活码支持离线校验与备份文件随档迁移。",
        },
      ];

  const handleRedeem = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    const check = verifyProLicenseKey(keyInput);
    if (!check.valid) {
      setError(
        isEn
          ? "Invalid license format or checksum (expected NP21-XXXX-XXXX-XXXX)"
          : check.error || "激活码无效"
      );
      soundFx.playErrorBuzz(0.35);
      return;
    }
    soundFx.playSessionComplete(0.5);
    await onActivatePro(check.normalizedKey);
    onClose();
  };

  const handleGetKeyClick = () => {
    if (CHECKOUT_URL) {
      if (window.neuropulse?.openExternal) {
        void window.neuropulse.openExternal(CHECKOUT_URL);
      } else {
        window.open(CHECKOUT_URL, "_blank", "noopener,noreferrer");
      }
      return;
    }
    const trialKey = generateSampleProKey("EARLYVIP");
    setKeyInput(trialKey);
    setShowSandboxHint(true);
    setError("");
  };

  return (
    <div className="fixed inset-0 z-[65] flex items-center justify-center bg-slate-950/88 backdrop-blur-xl p-4 overflow-y-auto">
      <div className="relative w-full max-w-lg rounded-3xl border border-amber-400/40 bg-gradient-to-b from-[#17130A] via-slate-950 to-[#090D18] p-5 sm:p-7 shadow-[0_0_80px_-15px_rgba(251,191,36,0.35)] my-auto space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 rounded-2xl bg-amber-500/20 border border-amber-400/45 flex items-center justify-center text-amber-300 shrink-0">
              <Crown className="w-6 h-6" />
            </div>
            <div>
              <div className="inline-flex items-center gap-1 text-[11px] font-bold text-amber-300 uppercase tracking-wider">
                <Sparkles className="w-3 h-3" />
                <span>NeuroPulse Pro · Lifetime</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black text-white">
                {profile.is_pro
                  ? isEn
                    ? "Pro Edition Activated"
                    : "已解锁 Pro 终身尊享版"
                  : isEn
                    ? "Unlock Full Neural Potential"
                    : "升级 Pro 终身买断版"}
              </h2>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-xl bg-slate-900 border border-slate-800 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Price Anchor Banner */}
        {!profile.is_pro && (
          <div className="flex items-center justify-between rounded-2xl bg-amber-500/10 border border-amber-400/30 px-4 py-3">
            <div>
              <div className="text-xs text-amber-200 font-bold">
                {isEn ? "Indie Early-Bird Lifetime Pass" : "早鸟独立买断特惠 · 永久有效"}
              </div>
              <div className="text-[11px] text-slate-400">
                {isEn ? "Pay once, unlock all Pro features forever" : "一杯咖啡钱，永久解锁高阶特训与尊享海报"}
              </div>
            </div>
            <div className="text-right shrink-0">
              <span className="text-2xl font-black text-amber-300">
                {isEn ? "$4.99" : "¥18"}
              </span>
              <span className="text-xs text-slate-500 line-through ml-1.5">
                {isEn ? "$12.99" : "¥48"}
              </span>
            </div>
          </div>
        )}

        {/* Benefits Grid */}
        <div className="space-y-2.5">
          {benefits.map((b, idx) => (
            <div
              key={idx}
              className="flex items-start gap-3 rounded-2xl bg-slate-900/75 border border-slate-800/90 p-3.5"
            >
              <CheckCircle2 className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
              <div>
                <div className="text-xs sm:text-sm font-bold text-white">{b.title}</div>
                <div className="text-[11px] text-slate-400 mt-0.5 leading-relaxed">{b.desc}</div>
              </div>
            </div>
          ))}
        </div>

        {profile.is_pro ? (
          <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 p-4 text-center space-y-1">
            <div className="text-sm font-extrabold text-emerald-200">
              ✓ {isEn ? "Lifetime License Active" : "终身授权码已绑定生效"}
            </div>
            <div className="text-xs font-mono text-slate-300">
              {profile.pro_license_key || "NP21-PRO-ACTIVE"}
            </div>
          </div>
        ) : (
          <form onSubmit={(e) => void handleRedeem(e)} className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row gap-2">
              <div className="relative flex-1">
                <KeyRound className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  placeholder="NP21-XXXX-XXXX-XXXX"
                  className="w-full rounded-xl bg-slate-950 border border-slate-700/90 pl-10 pr-3.5 py-2.5 text-xs sm:text-sm font-mono uppercase text-white outline-none focus:border-amber-400"
                />
              </div>
              <PushButton type="submit" variant="amber" size="md" className="justify-center shrink-0">
                <Zap className="w-4 h-4" />
                <span>{isEn ? "Activate Pro" : "立即兑换激活"}</span>
              </PushButton>
            </div>

            {error && <div className="text-xs text-rose-400 font-medium">{error}</div>}

            {showSandboxHint && (
              <div className="text-[11px] text-emerald-300 bg-emerald-500/10 border border-emerald-400/30 rounded-xl px-3 py-2">
                {isEn
                  ? "Early-access preview key auto-filled! Click 'Activate Pro' above to unlock immediately."
                  : "已为你自动填入内测先行体验激活码！点击右侧「立即兑换激活」即可免费体验完整 Pro 权益。"}
              </div>
            )}

            <div className="flex items-center justify-between text-xs pt-1">
              <button
                type="button"
                onClick={handleGetKeyClick}
                className="text-amber-300 hover:text-amber-200 font-bold underline cursor-pointer"
              >
                {CHECKOUT_URL
                  ? isEn
                    ? "Get Lifetime License Key →"
                    : "前往获取终身激活码 →"
                  : isEn
                    ? "No key yet? Claim Early-Access Trial Key →"
                    : "还没有激活码？点击领取内测先行体验码 →"}
              </button>
              <span className="text-[11px] text-slate-500">
                {isEn ? "100% Offline Verifiable" : "支持离线验证"}
              </span>
            </div>
          </form>
        )}
      </div>
    </div>
  );
};
