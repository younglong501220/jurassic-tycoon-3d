// 背景音樂：兩首原創曲目（西式、中式），可在遊戲內切換，預設西式。
// 設定（曲目、開關、音量）會記在瀏覽器裡，下次開啟沿用。
// 瀏覽器不允許網頁自動播放聲音，所以要等玩家第一次點擊或按鍵後才開始播放。

export type MusicTrackId = 'western' | 'chinese';

export const MUSIC_TRACKS: Record<MusicTrackId, { label: string; title: string; src: string }> = {
  western: { label: '西式', title: 'Where Giants Tread', src: './music/where-giants-tread-western.mp3' },
  chinese: { label: '中式', title: 'Where Giants Wake', src: './music/where-giants-wake-chinese.mp3' },
};

export interface MusicState {
  track: MusicTrackId;
  muted: boolean;
  volume: number; // 0..100
  playing: boolean;
}

// 手機（特別是 iPhone／iPad 的 Safari）只有在手指「放開」時才算玩家同意出聲，
// 只聽 pointerdown（手指剛按下）會一直被拒絕，所以改成同時聽放開、點擊和按鍵。
const GESTURE_EVENTS = ['pointerup', 'touchend', 'click', 'keydown'] as const;
function onNextGesture(fn: () => void) {
  const handler = () => {
    GESTURE_EVENTS.forEach((ev) => window.removeEventListener(ev, handler, true));
    fn();
  };
  GESTURE_EVENTS.forEach((ev) => window.addEventListener(ev, handler, true));
}
// iPhone 側邊的靜音開關會讓 Web Audio 沒有聲音；宣告這是「播放音樂」，靜音開關打開時也照常播放（Safari 16.4 起支援）
function preferPlaybackSession() {
  try {
    const s = (navigator as unknown as { audioSession?: { type: string } }).audioSession;
    if (s) s.type = 'playback';
  } catch {
    /* 不支援就略過 */
  }
}

const STORAGE_KEY = 'jurassic-tycoon-3d:bgm';
const DEFAULT_STATE: MusicState = { track: 'western', muted: false, volume: 45, playing: false };
const FADE_MS = 600;

function loadSettings(): MusicState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_STATE };
    const s = JSON.parse(raw);
    return {
      track: s.track === 'chinese' ? 'chinese' : 'western',
      muted: !!s.muted,
      volume: typeof s.volume === 'number' ? Math.max(0, Math.min(100, s.volume)) : DEFAULT_STATE.volume,
      playing: false,
    };
  } catch {
    return { ...DEFAULT_STATE };
  }
}

class BackgroundMusic {
  private state: MusicState = loadSettings();
  private audio: HTMLAudioElement | null = null;
  private listeners = new Set<() => void>();
  private unlocked = false;
  private fadeTimer: number | null = null;
  private hiddenPause = false;
  // iPhone／iPad 的 Safari 不能用 audio.volume 調音量，所以把音樂接到 Web Audio 的音量節點上
  private ctx: AudioContext | null = null;
  private gain: GainNode | null = null;

  constructor() {
    if (typeof window === 'undefined') return;
    preferPlaybackSession();
    onNextGesture(() => {
      if (this.unlocked) return;
      this.unlocked = true;
      this.sync();
    });
    // 切到別的分頁或把 App 縮到背景時暫停，回來再繼續
    document.addEventListener('visibilitychange', () => {
      if (!this.audio) return;
      if (document.hidden) {
        if (!this.audio.paused) {
          this.hiddenPause = true;
          this.audio.pause();
        }
      } else if (this.hiddenPause) {
        this.hiddenPause = false;
        this.sync();
      }
    });
  }

  // ---- 給 React 用的訂閱介面 ----
  subscribe = (fn: () => void) => {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  };
  getState = () => this.state;

  private set(patch: Partial<MusicState>) {
    this.state = { ...this.state, ...patch };
    try {
      const { track, muted, volume } = this.state;
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ track, muted, volume }));
    } catch {
      // 無痕模式等情況存不了就算了
    }
    this.listeners.forEach((fn) => fn());
  }

  // ---- 操作 ----
  setTrack(track: MusicTrackId) {
    if (track === this.state.track) return;
    this.set({ track });
    if (this.audio && !this.audio.paused) {
      // 淡出舊曲再換新曲
      this.fadeTo(0, () => {
        this.loadTrack();
        this.sync();
      });
    } else {
      this.loadTrack();
      this.sync();
    }
  }

  toggleMuted() {
    this.set({ muted: !this.state.muted });
    this.sync();
  }

  setVolume(volume: number) {
    const v = Math.max(0, Math.min(100, Math.round(volume)));
    this.set({ volume: v, muted: v === 0 ? this.state.muted : false });
    if (this.audio && this.fadeTimer === null) this.setVol(this.targetVolume());
    this.sync();
  }

  // ---- 內部 ----
  private targetVolume() {
    return this.state.muted ? 0 : (this.state.volume / 100) * 0.9;
  }

  private getVol() {
    return this.gain ? this.gain.gain.value : this.audio?.volume ?? 0;
  }

  private setVol(v: number) {
    if (this.gain) this.gain.gain.value = v;
    else if (this.audio) this.audio.volume = v;
  }

  private connectWebAudio() {
    if (this.gain || !this.audio) return;
    try {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      this.ctx = new Ctx();
      this.gain = this.ctx.createGain();
      this.gain.gain.value = 0;
      this.ctx.createMediaElementSource(this.audio).connect(this.gain);
      this.gain.connect(this.ctx.destination);
      this.audio.volume = 1;
    } catch {
      this.ctx = null;
      this.gain = null;
    }
  }

  private loadTrack() {
    const src = MUSIC_TRACKS[this.state.track].src;
    if (!this.audio) {
      this.audio = new Audio();
      this.audio.loop = true;
      this.audio.preload = 'auto';
      this.audio.addEventListener('play', () => this.set({ playing: true }));
      this.audio.addEventListener('pause', () => this.set({ playing: false }));
      if (this.unlocked) this.connectWebAudio();
    }
    if (!this.audio.src.endsWith(src.replace('./', '/'))) {
      this.audio.src = src;
    }
  }

  /** 依目前設定決定要播放或暫停 */
  private sync() {
    if (!this.unlocked || (typeof document !== 'undefined' && document.hidden)) return;
    const shouldPlay = !this.state.muted && this.state.volume > 0;
    if (!shouldPlay) {
      if (this.audio && !this.audio.paused) this.fadeTo(0, () => this.audio?.pause());
      return;
    }
    this.loadTrack();
    this.connectWebAudio();
    if (this.ctx && this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    const a = this.audio!;
    if (a.paused) {
      this.setVol(0);
      a.play().then(
        () => this.fadeTo(this.targetVolume()),
        () => {
          // 播放失敗（例如瀏覽器仍未允許），等下一次點擊再試
          this.unlocked = false;
          onNextGesture(() => {
            this.unlocked = true;
            this.sync();
          });
        },
      );
    } else {
      this.fadeTo(this.targetVolume());
    }
  }

  private fadeTo(target: number, done?: () => void) {
    const a = this.audio;
    if (!a) { done?.(); return; }
    if (this.fadeTimer !== null) window.clearInterval(this.fadeTimer);
    const start = this.getVol();
    const t0 = performance.now();
    this.fadeTimer = window.setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / FADE_MS);
      this.setVol(Math.max(0, Math.min(1, start + (target - start) * k)));
      if (k >= 1) {
        window.clearInterval(this.fadeTimer!);
        this.fadeTimer = null;
        done?.();
      }
    }, 30);
  }
}

export const backgroundMusic = new BackgroundMusic();
