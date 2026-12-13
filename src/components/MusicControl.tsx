import React, { useSyncExternalStore } from 'react';
import { Music, Music2 } from 'lucide-react';
import { backgroundMusic, MUSIC_TRACKS, MusicTrackId } from '../game/backgroundMusic';

/** 頂部列的背景音樂控制：開關、西式／中式切換、音量 */
export const MusicControl: React.FC = () => {
  const state = useSyncExternalStore(backgroundMusic.subscribe, backgroundMusic.getState);
  const off = state.muted || state.volume === 0;
  const trackIds = Object.keys(MUSIC_TRACKS) as MusicTrackId[];

  return (
    <div className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white/10 border border-white/20 shrink-0">
      <button
        onClick={() => backgroundMusic.toggleMuted()}
        title={off ? '開啟背景音樂' : '關閉背景音樂'}
        aria-label={off ? '開啟背景音樂' : '關閉背景音樂'}
        aria-pressed={!off}
        className={`flex items-center justify-center p-0.5 rounded transition-colors cursor-pointer ${
          off ? 'text-rose-300 hover:text-rose-200 opacity-70' : 'text-slate-100 hover:text-amber-300'
        }`}
      >
        {off ? <Music className="w-3.5 h-3.5" /> : <Music2 className="w-3.5 h-3.5" />}
      </button>
      <div className="flex rounded-md overflow-hidden border border-white/20" role="group" aria-label="背景音樂曲風">
        {trackIds.map((id) => (
          <button
            key={id}
            onClick={() => backgroundMusic.setTrack(id)}
            title={`${MUSIC_TRACKS[id].label}：${MUSIC_TRACKS[id].title}`}
            aria-pressed={state.track === id}
            className={`px-1.5 py-0.5 text-[11px] font-bold transition-colors cursor-pointer ${
              state.track === id ? 'bg-amber-400 text-slate-900' : 'text-slate-200 hover:bg-white/15'
            }`}
          >
            {MUSIC_TRACKS[id].label}
          </button>
        ))}
      </div>
      <input
        type="range"
        min={0}
        max={100}
        step={5}
        aria-label="調整背景音樂音量"
        value={state.muted ? 0 : state.volume}
        onChange={(e) => backgroundMusic.setVolume(Number(e.target.value))}
        className="hidden md:block w-14 accent-amber-400 cursor-pointer"
      />
    </div>
  );
};
