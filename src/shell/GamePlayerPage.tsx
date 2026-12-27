import { Suspense, lazy, useEffect, useMemo, useState, type ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Pause, Play, Volume2, VolumeX, Loader2 } from 'lucide-react';
import { getGameById } from '../games/registry';
import { useGamesStore } from '../shared/store';
import { soundFX } from '../shared/audio';
import type { GameShellProps } from '../shared/types';

const lazyCache = new Map<string, React.LazyExoticComponent<ComponentType<GameShellProps>>>();

function getLazyGame(
  gameId: string,
  loader: () => Promise<{ default: ComponentType<GameShellProps> }>
) {
  let comp = lazyCache.get(gameId);
  if (!comp) {
    comp = lazy(loader);
    lazyCache.set(gameId, comp);
  }
  return comp;
}

export function GamePlayerPage() {
  const { gameId } = useParams();
  const navigate = useNavigate();
  const [paused, setPaused] = useState(false);
  const muted = useGamesStore((s) => s.muted);
  const toggleMute = useGamesStore((s) => s.toggleMute);

  const manifest = useMemo(() => getGameById(gameId), [gameId]);

  useEffect(() => {
    setPaused(false);
  }, [gameId]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        setPaused((p) => !p);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      soundFX.stopRollSound();
    };
  }, []);

  if (!manifest || !manifest.available || !manifest.load) {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center bg-slate-950 p-6 text-center text-slate-100">
        <h1 className="text-2xl font-black text-amber-300">未找到该游戏或暂未上线</h1>
        <p className="mt-2 text-sm text-slate-400">你可以返回主导航页体验已上线的游戏。</p>
        <button
          onClick={() => navigate('/')}
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950 transition hover:brightness-110"
        >
          <ArrowLeft className="h-4 w-4" />
          <span>返回大厅</span>
        </button>
      </div>
    );
  }

  const LazyGame = getLazyGame(manifest.id, manifest.load);

  const handleExit = () => {
    soundFX.stopRollSound();
    navigate('/');
  };

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-slate-950 select-none">
      {/* Shared minimal translucent top bar */}
      <div className="pointer-events-none fixed top-3 right-3 left-3 z-40 flex items-center justify-between gap-2">
        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={handleExit}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-slate-100 shadow-lg backdrop-blur transition hover:border-amber-400/60 hover:text-amber-300"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>返回大厅</span>
          </button>
          <span className="hidden rounded-xl border border-white/10 bg-slate-950/65 px-3 py-1.5 text-xs font-bold text-amber-300 backdrop-blur xl:inline-block">
            {manifest.title}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          <button
            onClick={() => {
              soundFX.unlock();
              toggleMute();
            }}
            className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/15 bg-slate-950/75 text-slate-200 shadow-lg backdrop-blur transition hover:border-amber-400/60 hover:text-amber-300"
            title={muted ? '开启音效' : '静音'}
          >
            {muted ? <VolumeX className="h-4 w-4 text-rose-400" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <button
            onClick={() => setPaused((p) => !p)}
            className="flex items-center gap-1.5 rounded-xl border border-white/15 bg-slate-950/75 px-3 py-1.5 text-xs font-bold text-slate-100 shadow-lg backdrop-blur transition hover:border-amber-400/60 hover:text-amber-300"
          >
            {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
            <span className="hidden sm:inline">{paused ? '继续' : '暂停'}</span>
            <span className="keycap !h-4 !min-w-0 !px-1 !text-[9px]">ESC</span>
          </button>
        </div>
      </div>

      {/* Lazily loaded game viewport */}
      <Suspense
        fallback={
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-slate-950 text-slate-200">
            <Loader2 className="h-9 w-9 animate-spin text-amber-400" />
            <div className="text-sm font-bold">正在加载 {manifest.title}…</div>
            <div className="text-xs text-slate-400">正在初始化 3D 引擎与 Rapier3D 物理世界</div>
          </div>
        }
      >
        <LazyGame
          manifest={manifest}
          paused={paused}
          onTogglePause={() => setPaused((p) => !p)}
          onExit={handleExit}
        />
      </Suspense>

      {/* Shared Pause Modal */}
      {paused && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl border border-amber-400/35 bg-slate-900/95 p-6 text-center shadow-2xl">
            <h2 className="text-xl font-black text-white">游戏已暂停</h2>
            <p className="mt-1 text-xs text-slate-400">{manifest.title}</p>
            <div className="mt-6 flex flex-col gap-2.5">
              <button
                onClick={() => setPaused(false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-4 py-2.5 text-sm font-black text-slate-950 transition hover:brightness-110"
              >
                <Play className="h-4 w-4 fill-current" />
                <span>继续游戏</span>
              </button>
              <button
                onClick={handleExit}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 px-4 py-2.5 text-sm font-bold text-slate-200 transition hover:bg-slate-700"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>返回主导航页</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
