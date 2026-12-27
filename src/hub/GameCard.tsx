import { Link } from 'react-router-dom';
import { ArrowUpRight } from 'lucide-react';
import type { GameManifest } from '../shared/types';

interface GameCardProps {
  game: GameManifest;
  playHref?: string;
}

function RollySchematic() {
  return (
    <svg
      className="yh-item-chart"
      viewBox="0 0 220 74"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      {/* Arched kitchen track curve */}
      <path
        d="M8 58 Q74 16 140 42 T212 24"
        fill="none"
        className="yh-svg-sprout-stroke"
        strokeWidth="3"
        strokeLinecap="round"
      />
      <path
        d="M8 62 H212"
        fill="none"
        className="yh-svg-border-stroke"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      {/* Rolling cheese wheel silhouette */}
      <circle cx="88" cy="36" r="18" className="yh-svg-soft-fill yh-svg-accent-stroke" strokeWidth="2.5" />
      <circle cx="82" cy="31" r="3" className="yh-svg-sprout-fill" />
      <circle cx="95" cy="39" r="3.6" className="yh-svg-sprout-fill" />
      <circle cx="86" cy="45" r="2.2" className="yh-svg-accent-fill" />
      {/* Waypoint markers */}
      <circle cx="152" cy="40" r="3.5" className="yh-svg-accent-fill" />
      <circle cx="204" cy="26" r="4.5" className="yh-svg-sprout-fill yh-svg-accent-stroke" strokeWidth="2" />
    </svg>
  );
}

function PinballSchematic() {
  return (
    <svg
      className="yh-item-chart"
      viewBox="0 0 220 74"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <rect
        x="8"
        y="12"
        width="204"
        height="50"
        rx="12"
        className="yh-svg-soft-fill"
      />
      <path
        d="M28 52 L74 22 L126 48 L174 24 L200 44"
        fill="none"
        className="yh-svg-sprout-stroke"
        strokeWidth="2.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeDasharray="5 5"
      />
      <circle cx="74" cy="22" r="7" className="yh-svg-surface-fill yh-svg-accent-stroke" strokeWidth="2" />
      <circle cx="126" cy="48" r="8" className="yh-svg-sprout-fill yh-svg-accent-stroke" strokeWidth="2" />
      <circle cx="174" cy="24" r="6.5" className="yh-svg-surface-fill yh-svg-muted-stroke" strokeWidth="2" />
      <circle cx="28" cy="52" r="3.5" className="yh-svg-accent-fill" />
    </svg>
  );
}

function DriftSchematic() {
  return (
    <svg
      className="yh-item-chart"
      viewBox="0 0 220 74"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <path
        d="M16 56 C44 56, 56 18, 92 18 C128 18, 126 56, 162 56 C184 56, 196 36, 206 20"
        fill="none"
        className="yh-svg-border-stroke"
        strokeWidth="12"
        strokeLinecap="round"
        strokeOpacity="0.6"
      />
      <path
        d="M16 56 C44 56, 56 18, 92 18 C128 18, 126 56, 162 56 C184 56, 196 36, 206 20"
        fill="none"
        className="yh-svg-sprout-stroke"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
      <circle cx="92" cy="18" r="4" className="yh-svg-accent-fill" />
      <circle cx="162" cy="56" r="4" className="yh-svg-accent-fill" />
      <circle cx="206" cy="20" r="4.5" className="yh-svg-sprout-fill yh-svg-accent-stroke" strokeWidth="2" />
    </svg>
  );
}

export function GameCard({ game, playHref }: GameCardProps) {
  const isRolly = game.id === 'rolly-wheel';
  const statNum = isRolly ? '5 关' : '槽位';
  const statUnit = isRolly ? 'WebGPU · Rapier3D' : game.engineTag;

  return (
    <article className="yh-card yh-catalog-item" data-card-id={game.id}>
      <div className="yh-item-head">
        <h2 className="yh-item-title">{game.title}</h2>
        <span className={`yh-pill-status${game.available ? '' : ' is-muted'}`}>
          {game.available ? '可游玩' : '即将上线'}
        </span>
      </div>

      <div className="yh-item-body">
        {isRolly ? (
          <RollySchematic />
        ) : game.id === 'kitchen-pinball' ? (
          <PinballSchematic />
        ) : (
          <DriftSchematic />
        )}

        <div className="yh-item-stat">
          <div className="yh-stat-num yh-tabular">{statNum}</div>
          <div className="yh-stat-unit">{statUnit}</div>
        </div>
      </div>

      <div className="yh-item-foot">
        <p className="yh-item-tagline" title={game.tagline}>
          {game.tagline}
        </p>
        {game.available ? (
          <Link to={playHref ?? `/play/${game.id}`} className="yh-item-link">
            <span>进入游玩</span>
            <ArrowUpRight size={13} strokeWidth={2.2} aria-hidden="true" />
          </Link>
        ) : (
          <span className="yh-item-slot-note yh-mono">registry.ts</span>
        )}
      </div>
    </article>
  );
}
