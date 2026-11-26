import { useCallback, useEffect, useRef, useState } from 'react';
import { VanguardEngine } from './game/engine';
import { Difficulty, GamePhase, GameSettings, HudSnapshot } from './game/types';
import { MapStructureMarker } from './game/terrain';
import { TitleScreen } from './components/TitleScreen';
import { GameHUD } from './components/GameHUD';
import { GameModals } from './components/GameModals';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<VanguardEngine | null>(null);

  const [phase, setPhase] = useState<GamePhase>('title');
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [structures, setStructures] = useState<MapStructureMarker[]>([]);
  const [settings, setSettings] = useState<GameSettings>({
    sensitivity: 1.0,
    muted: false,
    difficulty: 'standard',
  });

  // Mount Three.js engine once in isolated container so React UI never disrupts the 60fps loop
  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const engine = new VanguardEngine(
      mount,
      (snapshot) => setHud(snapshot),
      (nextPhase) => setPhase(nextPhase)
    );
    engineRef.current = engine;
    setStructures(engine.getMapStructures());

    return () => {
      engine.dispose();
      engineRef.current = null;
    };
  }, []);

  const handleUpdateSettings = useCallback((partial: Partial<GameSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...partial };
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleDifficultyChange = useCallback(
    (difficulty: Difficulty) => {
      handleUpdateSettings({ difficulty });
    },
    [handleUpdateSettings]
  );

  const handleToggleMute = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, muted: !prev.muted };
      engineRef.current?.updateSettings(next);
      return next;
    });
  }, []);

  const handleStartMatch = useCallback(() => {
    engineRef.current?.startMatch(settings.difficulty);
  }, [settings.difficulty]);

  const handleResume = useCallback(() => {
    engineRef.current?.resumeMatch();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pauseMatch();
  }, []);

  const handleMainMenu = useCallback(() => {
    engineRef.current?.returnToTitle();
  }, []);

  const handleLockPointer = useCallback(() => {
    engineRef.current?.requestPointerLock();
  }, []);

  return (
    <main className="relative w-screen h-screen overflow-hidden bg-[#0e1217]">
      {/* Isolated WebGL Viewport Container */}
      <div
        ref={canvasMountRef}
        className={`w-full h-full ${phase === 'playing' ? 'cursor-crosshair' : 'cursor-default'}`}
      />

      {/* Title Screen over live sunlit valley */}
      {phase === 'title' && (
        <TitleScreen
          difficulty={settings.difficulty}
          muted={settings.muted}
          onDifficultyChange={handleDifficultyChange}
          onToggleMute={handleToggleMute}
          onStart={handleStartMatch}
        />
      )}

      {/* Active Low-Occlusion Tactical HUD */}
      {phase === 'playing' && hud && (
        <GameHUD
          hud={hud}
          structures={structures}
          muted={settings.muted}
          onToggleMute={handleToggleMute}
          onPause={handlePause}
          onLockPointer={handleLockPointer}
        />
      )}

      {/* Pause / Victory / Game Over Modals */}
      {(phase === 'paused' || phase === 'victory' || phase === 'gameover') && hud && (
        <GameModals
          hud={hud}
          settings={settings}
          onResume={handleResume}
          onRestart={handleStartMatch}
          onMainMenu={handleMainMenu}
          onUpdateSettings={handleUpdateSettings}
        />
      )}
    </main>
  );
}
