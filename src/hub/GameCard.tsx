import { Link } from 'react-router-dom';
import { Play, Lock, Trophy, Skull, Sparkles } from 'lucide-react';
import type { GameManifest } from '../shared/types';
import { useGamesStore } from '../shared/store';

interface GameCardProps {
  game: GameManifest;
}

function RollyIllustration() {
  return (
    <svg
      viewBox="0 0 420 210"
      className="h-full w-full select-none"
      xmlns="http://www.w3.org/2000/svg"
    >
      <defs>
        <linearGradient id="skyGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#89afd9" />
          <stop offset="58%" stopColor="#cfdce9" />
          <stop offset="100%" stopColor="#eeece8" />
        </linearGradient>
        <radialGradient id="sunGlow" cx="76%" cy="24%" r="40%">
          <stop offset="0%" stopColor="#fff7df" stopOpacity="0.9" />
          <stop offset="55%" stopColor="#fde7be" stopOpacity="0.25" />
          <stop offset="100%" stopColor="#fde7be" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="rollyFace" cx="42%" cy="38%" r="60%">
          <stop offset="0%" stopColor="#f7cf5b" />
          <stop offset="72%" stopColor="#e8a825" />
          <stop offset="100%" stopColor="#c88016" />
        </radialGradient>
      </defs>

      {/* Bright sunny sky above clouds */}
      <rect width="420" height="210" fill="url(#skyGrad)" />
      <rect width="420" height="210" fill="url(#sunGlow)" />

      {/* Soft distant cloud puffs */}
      <ellipse cx="70" cy="158" rx="76" ry="26" fill="#ffffff" opacity="0.72" />
      <ellipse cx="180" cy="166" rx="95" ry="28" fill="#f7f5f2" opacity="0.78" />
      <ellipse cx="330" cy="156" rx="98" ry="28" fill="#ffffff" opacity="0.82" />

      {/* Distant mini gantry arch */}
      <g transform="translate(332, 108) scale(0.75)" opacity="0.92">
        <rect x="0" y="0" width="7" height="44" fill="#dc2626" />
        <rect x="52" y="0" width="7" height="44" fill="#f8fafc" />
        <rect x="-2" y="0" width="63" height="8" fill="#f8fafc" stroke="#dc2626" strokeWidth="2" />
        <circle cx="30" cy="4" r="6" fill="#f5b91a" />
      </g>

      {/* Background floating oak plank deck with golden yellow trim */}
      <g transform="translate(260, 134)">
        <rect x="8" y="18" width="128" height="12" fill="#5b361c" />
        <rect x="3" y="11" width="138" height="7" fill="#f4c41c" />
        <polygon points="0,11 144,11 130,0 16,0" fill="#c79a6b" stroke="#7d532d" strokeWidth="1" />
      </g>

      {/* Foreground honey-oak floating plank deck with yellow trim & nails */}
      <g>
        <polygon points="0,174 300,152 300,210 0,210" fill="#6d4325" />
        <polygon points="0,167 300,145 300,156 0,178" fill="#f4c41c" />
        <polygon points="0,156 300,134 300,146 0,168" fill="#c39567" />
        <line x1="65" y1="151" x2="55" y2="165" stroke="#5a3418" strokeWidth="2" />
        <line x1="140" y1="146" x2="132" y2="159" stroke="#5a3418" strokeWidth="2" />
        <line x1="215" y1="140" x2="210" y2="153" stroke="#5a3418" strokeWidth="2" />
        {/* Tiny iron nail heads */}
        <circle cx="72" cy="158" r="1.8" fill="#40342b" />
        <circle cx="148" cy="152" r="1.8" fill="#40342b" />
        <circle cx="222" cy="146" r="1.8" fill="#40342b" />
      </g>

      {/* Soft diagonal afternoon shadow */}
      <ellipse cx="140" cy="154" rx="46" ry="9" fill="#3a2310" opacity="0.28" />

      {/* Hero Beveled Caramel-Band "ROLLY" Cheese Wheel + Cute Cream-White Red-Scarf Mouse */}
      <g className="animate-float-slow" style={{ transformOrigin: '196px 118px' }}>
        {/* Caramel-brown rim band */}
        <ellipse cx="182" cy="118" rx="34" ry="38" fill="#8f4a1d" stroke="#5e2e0f" strokeWidth="2" />
        <text x="166" y="122" fill="#f4cf73" fontSize="9.5" fontWeight="900" transform="rotate(-90 166 122)">
          ROLLY
        </text>
        {/* Golden sculpted cheese face */}
        <ellipse cx="204" cy="118" rx="32" ry="38" fill="url(#rollyFace)" stroke="#e6a528" strokeWidth="3" />
        {/* Swiss cheese holes */}
        <ellipse cx="196" cy="98" rx="6" ry="7" fill="#b96d16" />
        <ellipse cx="218" cy="108" rx="7" ry="8" fill="#b96d16" />
        <ellipse cx="202" cy="136" rx="5.5" ry="6" fill="#b96d16" />
        {/* Center mouse stamp */}
        <circle cx="206" cy="119" r="9" fill="none" stroke="#85461b" strokeWidth="2" />
        <circle cx="206" cy="120" r="4" fill="#85461b" />
        <circle cx="202" cy="116" r="2.2" fill="#85461b" />
        <circle cx="210" cy="116" r="2.2" fill="#85461b" />

        {/* Cute cream-white chibi Rolly mouse with knitted red scarf */}
        <g transform="translate(194, 70)">
          {/* Curved pink tail */}
          <path d="M-12 6 C-34 10, -40 -6, -32 -14" fill="none" stroke="#f1a9a0" strokeWidth="3.8" strokeLinecap="round" />
          {/* Peach feet */}
          <ellipse cx="-8" cy="11" rx="6.5" ry="3.6" fill="#f1a9a0" />
          <ellipse cx="9" cy="11" rx="6.5" ry="3.6" fill="#f1a9a0" />
          {/* Plump cream body */}
          <ellipse cx="0" cy="-2" rx="16" ry="13.5" fill="#f5efe7" stroke="#d8cfc3" strokeWidth="1.2" />
          {/* Big round cream head */}
          <circle cx="2" cy="-22" r="16" fill="#f5efe7" stroke="#d8cfc3" strokeWidth="1.2" />
          {/* Huge peach-lined ears */}
          <circle cx="-11" cy="-35" r="10.5" fill="#f5efe7" stroke="#d8cfc3" strokeWidth="1.2" />
          <circle cx="-11" cy="-35" r="6.8" fill="#f1a9a0" />
          <circle cx="15" cy="-35" r="10.5" fill="#f5efe7" stroke="#d8cfc3" strokeWidth="1.2" />
          <circle cx="15" cy="-35" r="6.8" fill="#f1a9a0" />
          {/* Knitted bright red scarf with fluttering white-striped tails */}
          <path d="M-16 -10 Q-28 -6 -32 4" fill="none" stroke="#e53935" strokeWidth="6" strokeLinecap="round" />
          <path d="M-26 -2 L-31 1" stroke="#ffffff" strokeWidth="2.5" />
          <ellipse cx="1" cy="-10" rx="14" ry="4.5" fill="#e53935" />
          {/* Cute button eye & pink nose */}
          <circle cx="10" cy="-23" r="2.6" fill="#1b1715" />
          <circle cx="9.2" cy="-24" r="0.9" fill="#ffffff" />
          <circle cx="17" cy="-19" r="2.8" fill="#ea858c" />
        </g>
      </g>

      {/* Floating golden cheese wedge collectible */}
      <g transform="translate(274, 86) rotate(-12)">
        <polygon points="0,12 24,0 24,22" fill="#f7c52e" stroke="#b9770e" strokeWidth="1.8" />
        <circle cx="16" cy="11" r="2.6" fill="#c47a12" />
      </g>
    </svg>
  );
}

function PlaceholderIllustration({ from, to, emoji }: { from: string; to: string; emoji: string }) {
  return (
    <div
      className="relative flex h-full w-full items-center justify-center overflow-hidden"
      style={{
        background: `linear-gradient(135deg, ${from}33 0%, #0f172a 55%, ${to}33 100%)`,
      }}
    >
      <div className="absolute inset-0 bg-[radial-gradient(circle_at_50%_40%,rgba(255,255,255,0.08),transparent_65%)]" />
      <div className="flex flex-col items-center gap-2 text-center opacity-80">
        <span className="text-5xl drop-shadow">{emoji}</span>
        <span className="rounded-full border border-white/15 bg-black/40 px-3 py-0.5 text-[11px] font-semibold tracking-wider text-slate-300">
          插件扩展槽位
        </span>
      </div>
    </div>
  );
}

export function GameCard({ game }: GameCardProps) {
  const rollyRecords = useGamesStore((s) => s.rollyRecords);
  const rollyTotalFalls = useGamesStore((s) => s.rollyTotalFalls);

  const isRolly = game.id === 'rolly-wheel';
  const completedCount = isRolly
    ? Object.values(rollyRecords).filter((r) => r.completed).length
    : 0;

  return (
    <div
      className={`group relative flex flex-col overflow-hidden rounded-2xl border bg-slate-900/85 shadow-xl backdrop-blur transition-all duration-200 ${
        game.available
          ? 'border-amber-400/35 hover:-translate-y-1 hover:border-amber-400/80 hover:shadow-amber-500/20'
          : 'border-slate-700/60 opacity-80 hover:border-slate-600'
      }`}
    >
      {/* Top banner artwork */}
      <div className="relative h-48 w-full overflow-hidden border-b border-slate-800/80">
        {isRolly ? (
          <RollyIllustration />
        ) : game.id === 'kitchen-pinball' ? (
          <PlaceholderIllustration from={game.accentFrom} to={game.accentTo} emoji="🍳" />
        ) : (
          <PlaceholderIllustration from={game.accentFrom} to={game.accentTo} emoji="🏎️" />
        )}

        {/* Top-left badge */}
        <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-full bg-slate-950/80 px-2.5 py-1 text-[11px] font-bold tracking-wide text-amber-300 ring-1 ring-amber-400/40 backdrop-blur">
          {game.available ? <Sparkles className="h-3 w-3" /> : <Lock className="h-3 w-3 text-slate-400" />}
          <span className={game.available ? 'text-amber-300' : 'text-slate-300'}>{game.badge}</span>
        </div>

        {/* Engine tag */}
        <div className="absolute right-3 bottom-3 rounded-md bg-slate-950/80 px-2 py-0.5 text-[10px] font-semibold text-slate-200 ring-1 ring-white/15 backdrop-blur">
          {game.engineTag}
        </div>
      </div>

      {/* Content */}
      <div className="flex flex-1 flex-col p-5">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-extrabold tracking-tight text-white transition group-hover:text-amber-300">
              {game.title}
            </h2>
            <p className="text-[11px] font-medium tracking-wider text-slate-400 uppercase">
              {game.englishTitle}
            </p>
          </div>
          <span
            className={`shrink-0 rounded-full px-2.5 py-0.5 text-[11px] font-bold ${
              game.available
                ? 'bg-red-500/20 text-red-300 ring-1 ring-red-400/35'
                : 'bg-slate-800 text-slate-400'
            }`}
          >
            {game.difficulty}
          </span>
        </div>

        <p className="mt-3 text-sm leading-relaxed text-slate-300">{game.tagline}</p>

        {/* Controls preview */}
        <div className="mt-4 flex flex-wrap gap-2">
          {game.controls.map((c) => (
            <div
              key={c.key}
              className="flex items-center gap-1.5 rounded-lg bg-slate-800/80 px-2 py-1 text-[11px] text-slate-300"
            >
              <span className="keycap !h-5 !min-w-[1.2rem] !px-1.5 !text-[10px]">{c.key}</span>
              <span>{c.label}</span>
            </div>
          ))}
        </div>

        {/* Stats row for Rolly */}
        {isRolly && (
          <div className="mt-4 flex items-center gap-4 rounded-xl border border-slate-800 bg-slate-950/60 px-3 py-2 text-xs">
            <div className="flex items-center gap-1.5 font-semibold text-emerald-300">
              <Trophy className="h-3.5 w-3.5" />
              <span>已通关 {completedCount} / 5 关</span>
            </div>
            <div className="flex items-center gap-1.5 font-semibold text-rose-300">
              <Skull className="h-3.5 w-3.5" />
              <span>累计坠落 {rollyTotalFalls} 次</span>
            </div>
          </div>
        )}

        <div className="mt-auto pt-5">
          {game.available ? (
            <Link
              to={`/play/${game.id}`}
              className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-red-500 via-amber-500 to-yellow-400 px-4 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/25 transition hover:brightness-110 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>开始游玩</span>
            </Link>
          ) : (
            <button
              disabled
              className="flex w-full cursor-not-allowed items-center justify-center gap-2 rounded-xl border border-slate-700/80 bg-slate-800/60 px-4 py-2.5 text-sm font-semibold text-slate-400"
            >
              <Lock className="h-4 w-4" />
              <span>即将上线 · 插件槽位预留</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
