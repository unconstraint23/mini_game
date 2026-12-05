import { Capacitor } from "@capacitor/core";
import { Haptics, ImpactStyle, NotificationType } from "@capacitor/haptics";
import { StatusBar, Style } from "@capacitor/status-bar";

class NativeBridge {
  private wakeLockSentinel: WakeLockSentinel | null = null;
  private reminderTimer: number | null = null;

  public isNativeMobile(): boolean {
    return Capacitor.isNativePlatform();
  }

  public getPlatform(): string {
    return Capacitor.getPlatform();
  }

  public async initMobileChrome(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await StatusBar.setStyle({ style: Style.Dark });
      if (Capacitor.getPlatform() === "android") {
        await StatusBar.setBackgroundColor({ color: "#070B14" });
      }
    } catch {
      // ignore if status bar plugin unavailable
    }
  }

  public async hapticTap(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Light });
    } catch {
      // ignore
    }
  }

  public async hapticLight(): Promise<void> {
    return this.hapticTap();
  }

  public async hapticMedium(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await Haptics.impact({ style: ImpactStyle.Medium });
    } catch {
      // ignore
    }
  }

  public async hapticSuccess(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await Haptics.notification({ type: NotificationType.Success });
    } catch {
      // ignore
    }
  }

  public async hapticWarning(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await Haptics.notification({ type: NotificationType.Warning });
    } catch {
      // ignore
    }
  }

  public async hapticError(): Promise<void> {
    if (!this.isNativeMobile()) return;
    try {
      await Haptics.notification({ type: NotificationType.Error });
    } catch {
      // ignore
    }
  }

  /** Keep phone/desktop screen awake during active training sessions */
  public async acquireWakeLock(): Promise<void> {
    if (typeof navigator === "undefined" || !("wakeLock" in navigator)) return;
    try {
      if (this.wakeLockSentinel) return;
      this.wakeLockSentinel = await navigator.wakeLock.request("screen");
      this.wakeLockSentinel.addEventListener("release", () => {
        this.wakeLockSentinel = null;
      });
    } catch {
      // ignore wake lock errors
    }
  }

  public async releaseWakeLock(): Promise<void> {
    if (!this.wakeLockSentinel) return;
    try {
      await this.wakeLockSentinel.release();
    } catch {
      // ignore
    } finally {
      this.wakeLockSentinel = null;
    }
  }

  /**
   * Local daily training reminder scheduler (offline-first, zero push server).
   * Requests browser/OS notification permission when enabled and schedules next local trigger.
   */
  public async configureDailyReminder(enabled: boolean, timeHHMM: string): Promise<boolean> {
    if (this.reminderTimer !== null && typeof window !== "undefined") {
      window.clearTimeout(this.reminderTimer);
      this.reminderTimer = null;
    }
    if (!enabled || typeof window === "undefined") {
      return false;
    }

    if ("Notification" in window) {
      if (Notification.permission === "default") {
        try {
          await Notification.requestPermission();
        } catch {
          // ignore
        }
      }
      if (Notification.permission === "granted") {
        const [hhRaw, mmRaw] = timeHHMM.split(":");
        const hh = Math.max(0, Math.min(23, parseInt(hhRaw || "20", 10)));
        const mm = Math.max(0, Math.min(59, parseInt(mmRaw || "30", 10)));
        const now = new Date();
        const next = new Date(now.getFullYear(), now.getMonth(), now.getDate(), hh, mm, 0, 0);
        if (next.getTime() <= now.getTime()) {
          next.setDate(next.getDate() + 1);
        }
        const delayMs = Math.min(2_147_000_000, next.getTime() - now.getTime());
        this.reminderTimer = window.setTimeout(() => {
          try {
            new Notification("NeuroPulse · 今日 5 分钟神经激活", {
              body: "保持连续打卡节奏，用 5 分钟组合课表唤醒专注力！",
              icon: "./icon-192.png",
            });
          } catch {
            // ignore
          }
        }, delayMs);
        return true;
      }
    }
    return true;
  }
}

export const nativeBridge = new NativeBridge();
