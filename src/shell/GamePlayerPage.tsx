import { Suspense, lazy, useEffect, useMemo, useState, type ComponentType } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, Loader2, Pause, Play, Volume2, VolumeX } from 'lucide-react';
import { getGameById } from '../games/registry';
import { soundFX } from '../shared/audio';
import { useGamesStore } from '../shared/store';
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
      <div className="yr-state-page">
        <div className="yr-state-sheet">
          <h1 className="yr-modal-title" style={{ marginTop: 0 }}>
            未找到该游戏
          </h1>
          <p className="yr-modal-sub">你可以返回主导航页体验已上线的游戏。</p>
          <div className="yr-modal-actions">
            <button type="button" onClick={() => navigate('/')} className="yr-btn-sprout">
              <ArrowLeft size={16} strokeWidth={2.2} aria-hidden="true" />
              <span>返回大厅</span>
            </button>
          </div>
        </div>
      </div>
    );
  }

  const LazyGame = getLazyGame(manifest.id, manifest.load);

  const handleExit = () => {
    soundFX.stopRollSound();
    navigate('/');
  };

  return (
    <div className="yr-shell-root">
      {/* Shared Yarrow translucent forest top bar */}
      <div className="yr-player-topbar">
        <div className="yr-topbar-group">
          <button
            type="button"
            onClick={handleExit}
            className="yr-forest-btn"
            aria-label="返回游戏大厅"
          >
            <ArrowLeft size={14} strokeWidth={2.2} aria-hidden="true" />
            <span>返回大厅</span>
          </button>
          <span className="yr-forest-title-pill">{manifest.title}</span>
        </div>

        <div className="yr-topbar-group">
          <button
            type="button"
            onClick={() => {
              soundFX.unlock();
              toggleMute();
            }}
            className={`yr-forest-icon-btn${muted ? '' : ' is-active'}`}
            title={muted ? '开启音效' : '静音'}
            aria-label={muted ? '开启音效' : '静音'}
          >
            {muted ? (
              <VolumeX size={16} strokeWidth={2.1} aria-hidden="true" />
            ) : (
              <Volume2 size={16} strokeWidth={2.1} aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={() => setPaused((p) => !p)}
            className={`yr-forest-btn${paused ? ' is-active' : ''}`}
            aria-label={paused ? '继续游戏' : '暂停游戏'}
          >
            {paused ? (
              <Play size={14} strokeWidth={2.2} aria-hidden="true" />
            ) : (
              <Pause size={14} strokeWidth={2.2} aria-hidden="true" />
            )}
            <span>{paused ? '继续' : '暂停'}</span>
            <span className={`yr-keycap${paused ? ' is-active' : ''}`}>ESC</span>
          </button>
        </div>
      </div>

      {/* Lazily loaded game viewport */}
      <Suspense
        fallback={
          <div className="yr-loading-stage">
            <Loader2 size={36} strokeWidth={2.2} className="yr-spinner" aria-hidden="true" />
            <div className="yr-modal-title" style={{ marginTop: 0, fontSize: '18px' }}>
              正在加载 {manifest.title}…
            </div>
            <div className="yr-modal-sub">正在初始化 3D 引擎与 Rapier3D 物理世界</div>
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

      {/* Shared Yarrow Pause Modal */}
      {paused && (
        <div className="yr-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="yr-pause-title">
          <div className="yr-modal-sheet">
            <h2 id="yr-pause-title" className="yr-modal-title" style={{ marginTop: 0 }}>
              游戏已暂停
            </h2>
            <p className="yr-modal-sub">{manifest.title}</p>
            <div className="yr-modal-actions">
              <button
                type="button"
                onClick={() => setPaused(false)}
                className="yr-btn-sprout"
              >
                <Play size={16} fill="currentColor" aria-hidden="true" />
                <span>继续游戏</span>
              </button>
              <button
                type="button"
                onClick={handleExit}
                className="yr-btn-forest"
              >
                <ArrowLeft size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>返回主导航页</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
