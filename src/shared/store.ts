import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { LevelRecord } from './types';

interface GamesStoreState {
  muted: boolean;
  volume: number;
  rollyRecords: Record<number, LevelRecord>;
  rollyTotalFalls: number;
  toggleMute: () => void;
  setVolume: (v: number) => void;
  recordRollyWin: (levelIdx: number, timeMs: number, falls: number) => void;
  incrementRollyFalls: () => void;
  resetRollyRecords: () => void;
}

const createInitialRollyRecords = (): Record<number, LevelRecord> => ({
  0: { bestTimeMs: null, bestFalls: null, completed: false },
  1: { bestTimeMs: null, bestFalls: null, completed: false },
  2: { bestTimeMs: null, bestFalls: null, completed: false },
  3: { bestTimeMs: null, bestFalls: null, completed: false },
  4: { bestTimeMs: null, bestFalls: null, completed: false },
});

export const useGamesStore = create<GamesStoreState>()(
  persist(
    (set) => ({
      muted: false,
      volume: 0.65,
      rollyRecords: createInitialRollyRecords(),
      rollyTotalFalls: 0,
      toggleMute: () => set((s) => ({ muted: !s.muted })),
      setVolume: (v) => set({ volume: Math.max(0, Math.min(1, v)) }),
      recordRollyWin: (levelIdx, timeMs, falls) =>
        set((s) => {
          const prev = s.rollyRecords[levelIdx] ?? {
            bestTimeMs: null,
            bestFalls: null,
            completed: false,
          };
          const bestTimeMs =
            prev.bestTimeMs === null ? timeMs : Math.min(prev.bestTimeMs, timeMs);
          const bestFalls =
            prev.bestFalls === null ? falls : Math.min(prev.bestFalls, falls);
          return {
            rollyRecords: {
              ...s.rollyRecords,
              [levelIdx]: { bestTimeMs, bestFalls, completed: true },
            },
          };
        }),
      incrementRollyFalls: () =>
        set((s) => ({ rollyTotalFalls: s.rollyTotalFalls + 1 })),
      resetRollyRecords: () =>
        set({ rollyRecords: createInitialRollyRecords(), rollyTotalFalls: 0 }),
    }),
    {
      name: 'plasticine-games-v1',
    }
  )
);

export function formatDurationMs(ms: number | null): string {
  if (ms === null || !Number.isFinite(ms)) return '--:--.-';
  const totalSec = Math.max(0, ms / 1000);
  const mins = Math.floor(totalSec / 60);
  const secs = Math.floor(totalSec % 60);
  const tenths = Math.floor((totalSec * 10) % 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}
