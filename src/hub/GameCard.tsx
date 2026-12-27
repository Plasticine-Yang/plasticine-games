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
      <path
        d="M8 58 Q74 14 140 42 T212 22"
        fill="none"
        className="yh-svg-sprout-stroke"
        strokeWidth="3.2"
        strokeLinecap="round"
      />
      <path
        d="M8 62 H212"
        fill="none"
        className="yh-svg-border-stroke"
        strokeWidth="1.5"
        strokeDasharray="4 4"
      />
      <circle
        cx="84"
        cy="34"
        r="19"
        className="yh-svg-soft-fill yh-svg-accent-stroke"
        strokeWidth="2.5"
      />
      <circle cx="78" cy="29" r="3.2" className="yh-svg-sprout-fill" />
      <circle cx="91" cy="37" r="3.8" className="yh-svg-sprout-fill" />
      <circle cx="82" cy="43" r="2.2" className="yh-svg-accent-fill" />
      <circle cx="152" cy="40" r="3.5" className="yh-svg-accent-fill" />
      <circle
        cx="204"
        cy="25"
        r="4.5"
        className="yh-svg-sprout-fill yh-svg-accent-stroke"
        strokeWidth="2"
      />
    </svg>
  );
}

function GenericGameSchematic() {
  return (
    <svg
      className="yh-item-chart"
      viewBox="0 0 220 74"
      preserveAspectRatio="xMidYMid meet"
      aria-hidden="true"
    >
      <rect x="10" y="14" width="200" height="46" rx="12" className="yh-svg-soft-fill" />
      <path
        d="M36 46 L86 26 L136 48 L186 26"
        fill="none"
        className="yh-svg-sprout-stroke"
        strokeWidth="2.6"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx="36" cy="46" r="4" className="yh-svg-accent-fill" />
      <circle cx="86" cy="26" r="5" className="yh-svg-sprout-fill yh-svg-accent-stroke" strokeWidth="2" />
      <circle cx="136" cy="48" r="4" className="yh-svg-accent-fill" />
      <circle cx="186" cy="26" r="5" className="yh-svg-sprout-fill yh-svg-accent-stroke" strokeWidth="2" />
    </svg>
  );
}

export function GameCard({ game, playHref }: GameCardProps) {
  const isRolly = game.id === 'rolly-wheel';
  const statNum = isRolly ? '5 关' : game.genre;
  const statUnit = isRolly ? 'WebGPU · Rapier3D' : game.engineTag;

  return (
    <article className="yh-card yh-catalog-item" data-card-id={game.id}>
      <div className="yh-item-head">
        <h2 className="yh-item-title">{game.title}</h2>
        <span className="yh-pill-status">可游玩</span>
      </div>

      <div className="yh-item-body">
        {isRolly ? <RollySchematic /> : <GenericGameSchematic />}

        <div className="yh-item-stat">
          <div className="yh-stat-num yh-tabular">{statNum}</div>
          <div className="yh-stat-unit">{statUnit}</div>
        </div>
      </div>

      <p className="yh-item-desc">{game.tagline}</p>

      {game.controls.length > 0 && (
        <div className="yh-item-keys" aria-label="快捷操作预览">
          {game.controls.slice(0, 4).map((ctrl) => (
            <span key={ctrl.key} className="yh-mini-key">
              <span className="yh-mini-kbd yh-mono">{ctrl.key}</span>
              <span>{ctrl.label}</span>
            </span>
          ))}
        </div>
      )}

      <div className="yh-item-foot">
        <span className="yh-item-tagline">
          {game.difficulty} · 5 座室内厨房 · 默认丝滑爽玩
        </span>
        <Link to={playHref ?? `/play/${game.id}`} className="yh-item-link">
          <span>进入游玩</span>
          <ArrowUpRight size={13} strokeWidth={2.2} aria-hidden="true" />
        </Link>
      </div>
    </article>
  );
}
