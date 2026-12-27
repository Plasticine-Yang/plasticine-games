import { useMemo, useState } from 'react';
import { Gamepad2, Search, Volume2, VolumeX, Trophy, Layers } from 'lucide-react';
import { GAME_REGISTRY } from '../games/registry';
import { useGamesStore } from '../shared/store';
import { GameCard } from './GameCard';

const FILTER_OPTIONS = ['全部', '3D 物理跑酷', '即将上线'] as const;

export function HubPage() {
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState<(typeof FILTER_OPTIONS)[number]>('全部');
  const muted = useGamesStore((s) => s.muted);
  const toggleMute = useGamesStore((s) => s.toggleMute);
  const rollyRecords = useGamesStore((s) => s.rollyRecords);

  const totalCleared = useMemo(
    () => Object.values(rollyRecords).filter((r) => r.completed).length,
    [rollyRecords]
  );

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_REGISTRY.filter((g) => {
      const matchGenre = genre === '全部' || g.genre === genre;
      const matchQuery =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.englishTitle.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.engineTag.toLowerCase().includes(q);
      return matchGenre && matchQuery;
    });
  }, [genre, query]);

  return (
    <div className="min-h-screen bg-[#090d16] text-slate-100">
      {/* Decorative subtle arcade grid backdrop */}
      <div className="pointer-events-none fixed inset-0 bg-[radial-gradient(ellipse_at_top,rgba(245,158,11,0.12),transparent_55%),radial-gradient(ellipse_at_bottom_right,rgba(239,68,68,0.09),transparent_50%)]" />
      <div
        className="pointer-events-none fixed inset-0 opacity-[0.04]"
        style={{
          backgroundImage:
            'linear-gradient(to right, #fff 1px, transparent 1px), linear-gradient(to bottom, #fff 1px, transparent 1px)',
          backgroundSize: '42px 42px',
        }}
      />

      <div className="relative mx-auto flex min-h-screen max-w-6xl flex-col px-6 py-8">
        {/* Top bar */}
        <header className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800/80 pb-6">
          <div className="flex items-center gap-3.5">
            <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-gradient-to-br from-red-500 via-amber-500 to-yellow-300 text-slate-950 shadow-lg shadow-amber-500/25">
              <Gamepad2 className="h-7 w-7 stroke-[2.5]" />
            </div>
            <div>
              <h1 className="text-2xl font-black tracking-tight text-white">
                Plasticine Games
              </h1>
              <p className="text-xs font-medium text-slate-400">
                插件化多游戏游乐场 · 点击即玩 · 零外部资源等待
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 rounded-xl border border-slate-800 bg-slate-900/80 px-3.5 py-2 text-xs font-semibold text-slate-300 sm:flex">
              <Trophy className="h-4 w-4 text-amber-400" />
              <span>总通关进度 {totalCleared} / 5</span>
            </div>
            <button
              onClick={toggleMute}
              className="flex h-9 w-9 items-center justify-center rounded-xl border border-slate-800 bg-slate-900/80 text-slate-300 transition hover:border-amber-400/50 hover:text-amber-300"
              title={muted ? '开启音效' : '静音'}
              aria-label={muted ? '开启音效' : '静音'}
            >
              {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
            </button>
          </div>
        </header>

        {/* Hero banner */}
        <section className="mt-8 flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/35 bg-amber-500/10 px-3 py-1 text-xs font-bold text-amber-300">
              <Layers className="h-3.5 w-3.5" />
              <span>重磅焕新：5 关 WebGPU 厨房奥德赛（WebGPU Kitchen Odyssey）</span>
            </div>
            <h2 className="mt-3 text-3xl font-black tracking-tight text-white sm:text-4xl">
              选择一款游戏，立刻开滚
            </h2>
            <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">
              每款游戏独立拆包懒加载、独立引擎与音频生命周期。退出游戏返回大厅时自动销毁 WebGL 与物理世界，后续新游戏只需注册到{' '}
              <code className="rounded bg-slate-800 px-1.5 py-0.5 text-amber-300">
                src/games/registry.ts
              </code>{' '}
              即可自动出现在这里。
            </p>
          </div>
        </section>

        {/* Filter & search controls */}
        <div className="mt-7 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-2">
            {FILTER_OPTIONS.map((opt) => (
              <button
                key={opt}
                onClick={() => setGenre(opt)}
                className={`rounded-xl px-4 py-1.5 text-xs font-bold transition ${
                  genre === opt
                    ? 'bg-amber-400 text-slate-950 shadow-md shadow-amber-500/20'
                    : 'border border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600 hover:text-white'
                }`}
              >
                {opt}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="搜索游戏、引擎或标签..."
              className="w-full rounded-xl border border-slate-800 bg-slate-900/80 py-2 pr-3 pl-9 text-xs text-slate-100 placeholder-slate-500 outline-none transition focus:border-amber-400/60"
            />
          </div>
        </div>

        {/* Game cards grid */}
        <main className="mt-7 grid flex-1 grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-3">
          {filteredGames.map((game) => (
            <GameCard key={game.id} game={game} />
          ))}
          {filteredGames.length === 0 && (
            <div className="col-span-full flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-800 bg-slate-900/40 py-16 text-center">
              <p className="text-sm font-semibold text-slate-300">没有找到匹配的游戏</p>
              <button
                onClick={() => {
                  setQuery('');
                  setGenre('全部');
                }}
                className="mt-3 rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-slate-700"
              >
                重置筛选
              </button>
            </div>
          )}
        </main>

        {/* Footer */}
        <footer className="mt-12 flex flex-wrap items-center justify-between gap-2 border-t border-slate-800/80 pt-5 text-[11px] text-slate-500">
          <span>Plasticine Games · Three.js WebGPU 厨房奥德赛（5 关室内奇观）+ Rapier3D · 支持外部 GLB 资产</span>
          <span>存档保存在浏览器 localStorage · 程序化 PBR 与 Web Audio 合成</span>
        </footer>
      </div>
    </div>
  );
}
