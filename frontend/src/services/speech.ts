import { Capacitor } from "@capacitor/core";
import { TextToSpeech } from "@capacitor-community/text-to-speech";
import type { TtsEngineMode } from "../types/game";
import { api } from "./api";
import { BUNDLED_CUE_MAP } from "./bundledCues";
import { soundFx } from "./soundFx";

export interface SpeakOptions {
  rate: number;
  volume: number;
  engine: TtsEngineMode;
  voiceName?: string;
  nativeAvailable?: boolean;
}

class SpeechManager {
  private audioCache = new Map<string, string>(); // key -> blob URL (native desktop TTS)
  private bundledBufferCache = new Map<string, AudioBuffer>(); // url -> decoded WebAudio buffer
  private activeSource: AudioBufferSourceNode | null = null;
  private currentAudio: HTMLAudioElement | null = null;
  private voices: SpeechSynthesisVoice[] = [];
  private listeners = new Set<() => void>();
  private audioCtx: AudioContext | null = null;

  constructor() {
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      this.refreshVoices();
      window.speechSynthesis.addEventListener?.("voiceschanged", () => {
        this.refreshVoices();
      });
    }
  }

  private getAudioContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.audioCtx) {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (Ctx) {
        this.audioCtx = new Ctx();
      }
    }
    if (this.audioCtx && this.audioCtx.state === "suspended") {
      void this.audioCtx.resume().catch(() => {});
    }
    return this.audioCtx;
  }

  public refreshVoices(): SpeechSynthesisVoice[] {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return [];
    }
    const list = window.speechSynthesis.getVoices();
    this.voices = [...list].sort((a, b) => {
      const aZh = a.lang.toLowerCase().startsWith("zh") ? 0 : 1;
      const bZh = b.lang.toLowerCase().startsWith("zh") ? 0 : 1;
      if (aZh !== bZh) return aZh - bZh;
      return a.name.localeCompare(b.name);
    });
    this.listeners.forEach((fn) => fn());
    return this.voices;
  }

  public getVoices(): SpeechSynthesisVoice[] {
    if (this.voices.length === 0) {
      this.refreshVoices();
    }
    return this.voices;
  }

  public subscribeVoices(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  public hasChineseWebVoice(): boolean {
    return this.getVoices().some((v) => v.lang.toLowerCase().startsWith("zh"));
  }

  public isBundledCue(text: string): boolean {
    return Boolean(BUNDLED_CUE_MAP[text.trim()]);
  }

  public pickBestWebVoice(preferredName?: string, wantEnglish = false): SpeechSynthesisVoice | null {
    const all = this.getVoices();
    if (all.length === 0) return null;
    if (preferredName) {
      const exact = all.find((v) => v.name === preferredName);
      if (exact) return exact;
    }
    if (wantEnglish) {
      const enOrder = ["Samantha", "Alex", "Google US English", "Aria", "Jenny", "Daniel"];
      for (const key of enOrder) {
        const hit = all.find(
          (v) =>
            v.lang.toLowerCase().startsWith("en") &&
            v.name.toLowerCase().includes(key.toLowerCase())
        );
        if (hit) return hit;
      }
      return all.find((v) => v.lang.toLowerCase().startsWith("en")) || all[0];
    }
    const preferredOrder = [
      "Tingting",
      "Ting-Ting",
      "Xiaoxiao",
      "Huihui",
      "Yaoyao",
      "Sinji",
      "Meijia",
    ];
    for (const key of preferredOrder) {
      const hit = all.find(
        (v) =>
          v.lang.toLowerCase().startsWith("zh") &&
          v.name.toLowerCase().includes(key.toLowerCase())
      );
      if (hit) return hit;
    }
    return all.find((v) => v.lang.toLowerCase().startsWith("zh")) || all[0];
  }

  public stop(): void {
    if (this.activeSource) {
      try {
        this.activeSource.stop();
        this.activeSource.disconnect();
      } catch {
        // ignore
      }
      this.activeSource = null;
    }
    if (Capacitor.isNativePlatform()) {
      void TextToSpeech.stop().catch(() => {});
    }
    if (typeof window !== "undefined" && "speechSynthesis" in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    if (this.currentAudio) {
      try {
        this.currentAudio.pause();
        this.currentAudio.currentTime = 0;
      } catch {
        // ignore
      }
      this.currentAudio = null;
    }
  }

  private cacheKey(text: string, rate: number): string {
    return `${text.trim()}|${rate.toFixed(2)}`;
  }

  private async loadBundledBuffer(url: string): Promise<AudioBuffer | null> {
    const existing = this.bundledBufferCache.get(url);
    if (existing) return existing;
    const ctx = this.getAudioContext();
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      if (arr.byteLength < 512) return null;
      const decoded = await ctx.decodeAudioData(arr.slice(0));
      this.bundledBufferCache.set(url, decoded);
      return decoded;
    } catch {
      return null;
    }
  }

  private async speakViaBundledClip(
    url: string,
    rate: number,
    volume: number
  ): Promise<boolean> {
    const ctx = this.getAudioContext();
    const buf = await this.loadBundledBuffer(url);
    if (ctx && buf) {
      return new Promise<boolean>((resolve) => {
        try {
          const source = ctx.createBufferSource();
          const gain = ctx.createGain();
          source.buffer = buf;
          // Recorded at ~195wpm (~1.05x); adjust playbackRate smoothly
          source.playbackRate.value = Math.max(0.72, Math.min(1.65, rate / 1.05));
          gain.gain.value = Math.max(0.1, Math.min(1.2, volume));
          source.connect(gain);
          gain.connect(ctx.destination);
          this.activeSource = source;
          source.onended = () => {
            if (this.activeSource === source) this.activeSource = null;
            resolve(true);
          };
          source.start(0);
        } catch {
          resolve(false);
        }
      });
    }

    // HTMLAudio fallback if AudioContext is restricted
    return new Promise<boolean>((resolve) => {
      try {
        const audio = new Audio(url);
        audio.volume = Math.max(0.1, Math.min(1.0, volume));
        audio.playbackRate = Math.max(0.75, Math.min(1.65, rate / 1.05));
        this.currentAudio = audio;
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(ok);
        };
        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        audio.play().catch(() => finish(false));
      } catch {
        resolve(false);
      }
    });
  }

  public async prewarm(texts: string[], options: SpeakOptions): Promise<void> {
    const unique = Array.from(new Set(texts.map((t) => t.trim()).filter(Boolean)));
    const unbundled: string[] = [];

    await Promise.all(
      unique.map(async (t) => {
        const bundledUrl = BUNDLED_CUE_MAP[t];
        if (bundledUrl && !options.voiceName) {
          await this.loadBundledBuffer(bundledUrl);
        } else {
          unbundled.push(t);
        }
      })
    );

    if (unbundled.length === 0 || Capacitor.isNativePlatform() || api.isLocalOfflineMode()) {
      return;
    }

    const useNative =
      options.engine === "native" ||
      (options.engine === "auto" && !this.hasChineseWebVoice() && options.nativeAvailable);
    if (!useNative) return;

    try {
      await api.prewarmNativeTts(unbundled, options.rate);
      await Promise.all(
        unbundled.map(async (text) => {
          const key = this.cacheKey(text, options.rate);
          if (this.audioCache.has(key)) return;
          try {
            const buf = await api.synthesizeNativeTts(text, options.rate);
            const blob = new Blob([buf], { type: "audio/wav" });
            this.audioCache.set(key, URL.createObjectURL(blob));
          } catch {
            // ignore individual failures during prewarm
          }
        })
      );
    } catch {
      // optional prewarm
    }
  }

  public async speak(text: string, options: SpeakOptions): Promise<void> {
    const clean = text.trim();
    if (!clean) return;

    this.stop();

    const isAsciiEnglish = /^[a-zA-Z0-9\s,!.'-]+$/.test(clean) && /[a-zA-Z]/.test(clean);

    // 1. Zero-latency built-in offline Chinese voice pack (<5ms response, works on ROMs without TTS)
    const bundledUrl = !isAsciiEnglish ? BUNDLED_CUE_MAP[clean] : undefined;
    if (bundledUrl && options.engine !== "webspeech" && !options.voiceName) {
      const clipOk = await this.speakViaBundledClip(bundledUrl, options.rate, options.volume);
      if (clipOk) return;
    }

    // 2. Capacitor Native TTS on iOS / Android for custom or English words
    if (Capacitor.isNativePlatform() && options.engine !== "webspeech") {
      const mobileOk = await this.speakViaCapacitorNative(
        clean,
        options.rate,
        options.volume,
        isAsciiEnglish ? "en-US" : "zh-CN"
      );
      if (mobileOk) return;
    }

    // 3. Electron Desktop OS Native TTS (`say` / Win11 SAPI) when selected or WebSpeech lacks Chinese
    const preferDesktopNative =
      !api.isLocalOfflineMode() &&
      (options.engine === "native" ||
        (options.engine === "auto" && !this.hasChineseWebVoice() && Boolean(options.nativeAvailable)));

    if (preferDesktopNative) {
      const ok = await this.speakViaNativeBackend(clean, options.rate, options.volume);
      if (ok) return;
    }

    // 4. Standard WebSpeech API
    const webOk = await this.speakViaWebSpeech(clean, options);
    if (webOk) return;

    // 5. Secondary fallback to bundled clip (even if webspeech was requested) or desktop native
    if (bundledUrl) {
      const clipOk = await this.speakViaBundledClip(bundledUrl, options.rate, options.volume);
      if (clipOk) return;
    }
    if (options.nativeAvailable && !api.isLocalOfflineMode()) {
      const nativeOk = await this.speakViaNativeBackend(clean, options.rate, options.volume);
      if (nativeOk) return;
    }

    // 6. Ultimate acoustic pulse fallback so devices without ANY TTS never go completely silent
    soundFx.playCuePing("item_a", 0, 0.55);
  }

  private async speakViaCapacitorNative(
    text: string,
    rate: number,
    volume: number,
    lang: "zh-CN" | "en-US" = "zh-CN"
  ): Promise<boolean> {
    try {
      await TextToSpeech.speak({
        text,
        lang,
        rate: Math.max(0.6, Math.min(1.8, rate)),
        pitch: 1.0,
        volume: Math.max(0.1, Math.min(1.0, volume)),
        category: "playback",
      });
      return true;
    } catch {
      return false;
    }
  }

  private speakViaWebSpeech(text: string, options: SpeakOptions): Promise<boolean> {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) {
      return Promise.resolve(false);
    }

    return new Promise<boolean>((resolve) => {
      let settled = false;
      const done = (ok: boolean) => {
        if (settled) return;
        settled = true;
        clearTimeout(guardTimer);
        resolve(ok);
      };

      const guardTimer = setTimeout(() => done(true), Math.max(2400, text.length * 420));

      try {
        const wantEn = /^[a-zA-Z0-9\s,!.'-]+$/.test(text) && /[a-zA-Z]/.test(text);
        const utterance = new SpeechSynthesisUtterance(text);
        utterance.lang = wantEn ? "en-US" : "zh-CN";
        utterance.rate = Math.max(0.7, Math.min(1.8, options.rate));
        utterance.volume = Math.max(0.1, Math.min(1.0, options.volume));
        const voice = this.pickBestWebVoice(options.voiceName, wantEn);
        if (voice) {
          utterance.voice = voice;
          utterance.lang = voice.lang;
        }
        utterance.onend = () => done(true);
        utterance.onerror = () => done(false);
        window.speechSynthesis.speak(utterance);
      } catch {
        done(false);
      }
    });
  }

  private async speakViaNativeBackend(
    text: string,
    rate: number,
    volume: number
  ): Promise<boolean> {
    try {
      const key = this.cacheKey(text, rate);
      let url = this.audioCache.get(key);
      if (!url) {
        const buf = await api.synthesizeNativeTts(text, rate);
        const blob = new Blob([buf], { type: "audio/wav" });
        url = URL.createObjectURL(blob);
        this.audioCache.set(key, url);
      }

      return await new Promise<boolean>((resolve) => {
        const audio = new Audio(url);
        audio.volume = Math.max(0.1, Math.min(1.0, volume));
        this.currentAudio = audio;
        let settled = false;
        const finish = (ok: boolean) => {
          if (settled) return;
          settled = true;
          if (this.currentAudio === audio) this.currentAudio = null;
          resolve(ok);
        };
        audio.onended = () => finish(true);
        audio.onerror = () => finish(false);
        audio.play().catch(() => finish(false));
      });
    } catch {
      return false;
    }
  }
}

export const speechManager = new SpeechManager();
