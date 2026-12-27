import type { ComponentType } from 'react';

export interface GameControlHint {
  key: string;
  label: string;
}

export interface GameShellProps {
  manifest: GameManifest;
  paused: boolean;
  onTogglePause: () => void;
  onExit: () => void;
}

export interface GameManifest {
  id: string;
  title: string;
  englishTitle: string;
  tagline: string;
  description: string;
  genre: string;
  engineTag: string;
  difficulty: string;
  badge: string;
  accentFrom: string;
  accentTo: string;
  controls: GameControlHint[];
  available: boolean;
  load?: () => Promise<{ default: ComponentType<GameShellProps> }>;
}

export interface LevelRecord {
  bestTimeMs: number | null;
  bestFalls: number | null;
  completed: boolean;
}
