import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LobbyOverlay, LocalFighterConfig } from './components/LobbyOverlay';
import { HudPlayerInfo, MatchHud } from './components/MatchHud';
import { soundEngine } from './game/audio';
import { computeBotShot } from './game/bot';
import { MultiplayerClient } from './game/multiplayer';
import { BOT_PROFILES } from './game/pens';
import {
  applyFlickImpulse,
  createInitialPens,
  evaluateRoundWinner,
  getNextStandingTurn,
  isSimulationSettled,
  stepPhysics,
} from './game/physics';
import { PenFightScene } from './game/scene3d';
import {
  ALL_SLOTS,
  AimPreview,
  AppScreen,
  ArenaMode,
  BotDifficulty,
  CameraPreset,
  GameMode,
  MatchFormat,
  PenBody,
  PlayerSlot,
  PresenceOffer,
  RoomStatePayload,
  RulesMode,
  ShotMode,
  StrikeSnapshot,
} from './game/types';

function clonePens(pens: PenBody[]): PenBody[] {
  return pens.map((p) => ({ ...p }));
}

const INITIAL_FIGHTERS: Record<PlayerSlot, LocalFighterConfig> = {
  p1: { slot: 'p1', name: 'Arjun', avatarId: 'arjun', penId: 'butterflow', isBot: false },
  p2: { slot: 'p2', name: 'Player 2', avatarId: 'fatima', penId: 'achiever', isBot: false },
  p3: { slot: 'p3', name: 'Player 3', avatarId: 'bunty', penId: 'uniball', isBot: false },
  p4: { slot: 'p4', name: 'Player 4', avatarId: 'kabir', penId: 'reynolds', isBot: false },
};

const EMPTY_SCORES: Record<PlayerSlot, number> = { p1: 0, p2: 0, p3: 0, p4: 0 };

export default function App() {
  const stageRootRef = useRef<HTMLDivElement | null>(null);
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const sceneRef = useRef<PenFightScene | null>(null);
  const mpRef = useRef<MultiplayerClient | null>(null);

  const [viewportSize, setViewportSize] = useState<{ w: number; h: number }>(() => ({
    w: typeof window !== 'undefined' ? window.innerWidth : 1280,
    h: typeof window !== 'undefined' ? window.innerHeight : 720,
  }));
  const [isFullscreen, setIsFullscreen] = useState<boolean>(false);

  const [screen, setScreen] = useState<AppScreen>('lobby');
  const [gameMode, setGameMode] = useState<GameMode>('bot');
  const [matchFormat, setMatchFormat] = useState<MatchFormat>('1v1');
  const [rules, setRules] = useState<RulesMode>('classic');
  const [arena, setArena] = useState<ArenaMode>('open_desk');
  const [bestOf, setBestOf] = useState<number>(3);
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('medium');

  const [fighters, setFighters] = useState<Record<PlayerSlot, LocalFighterConfig>>(INITIAL_FIGHTERS);
  const [showcaseSlot, setShowcaseSlot] = useState<PlayerSlot>('p1');

  const [mySlot, setMySlot] = useState<PlayerSlot>('p1');
  const [currentTurn, setCurrentTurn] = useState<PlayerSlot>('p1');
  const [roundNumber, setRoundNumber] = useState<number>(1);
  const [scores, setScores] = useState<Record<PlayerSlot, number>>(EMPTY_SCORES);
  const [fallenSlots, setFallenSlots] = useState<Record<PlayerSlot, boolean>>({
    p1: false,
    p2: false,
    p3: false,
    p4: false,
  });
  const [matchWinner, setMatchWinner] = useState<PlayerSlot | null>(null);
  const [matchStats, setMatchStats] = useState<{
    flicks: number;
    hits: number;
    rounds: number;
  }>({ flicks: 0, hits: 0, rounds: 1 });

  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [isMuted, setIsMuted] = useState<boolean>(false);
  const [ambientEnabled, setAmbientEnabled] = useState<boolean>(true);
  const [shotMode, setShotMode] = useState<ShotMode>('flick');
  const [cameraPreset, setCameraPreset] = useState<CameraPreset>('side');
  const [autoFlipPassPlay, setAutoFlipPassPlay] = useState<boolean>(true);

  const [bannerState, setBannerState] = useState<{
    text: string;
    subtext: string | null;
    key: number;
    isRoundIntro: boolean;
    offerReplay?: boolean;
  } | null>(null);
  const [roundIntroActive, setRoundIntroActive] = useState<boolean>(false);
  const [isSlowMoKo, setIsSlowMoKo] = useState<boolean>(false);
  const [isReplaying, setIsReplaying] = useState<boolean>(false);
  const [hasReplay, setHasReplay] = useState<boolean>(false);
  const [banterMessage, setBanterMessage] = useState<{
    slot: PlayerSlot;
    text: string;
  } | null>(null);
  const [aimPreview, setAimPreview] = useState<AimPreview | null>(null);
  const [simRunningUi, setSimRunningUi] = useState<boolean>(false);

  const [onlineRoom, setOnlineRoom] = useState<RoomStatePayload | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState<string>('');
  const [presenceOffer, setPresenceOffer] = useState<PresenceOffer | null>(null);

  const isPortrait = viewportSize.h > viewportSize.w;
  const stageW = isPortrait ? viewportSize.h : viewportSize.w;
  const stageH = isPortrait ? viewportSize.w : viewportSize.h;
  const compactLandscape = stageH < 540;

  useEffect(() => {
    const updateSize = () => {
      setViewportSize({
        w: window.visualViewport?.width ?? window.innerWidth,
        h: window.visualViewport?.height ?? window.innerHeight,
      });
    };
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
      updateSize();
    };
    window.addEventListener('resize', updateSize);
    window.addEventListener('orientationchange', updateSize);
    window.visualViewport?.addEventListener('resize', updateSize);
    document.addEventListener('fullscreenchange', onFsChange);
    return () => {
      window.removeEventListener('resize', updateSize);
      window.removeEventListener('orientationchange', updateSize);
      window.visualViewport?.removeEventListener('resize', updateSize);
      document.removeEventListener('fullscreenchange', onFsChange);
    };
  }, []);

  useEffect(() => {
    sceneRef.current?.setForceRotated(isPortrait);
    const raf = requestAnimationFrame(() => {
      sceneRef.current?.forceResize();
    });
    return () => cancelAnimationFrame(raf);
  }, [isPortrait, viewportSize.w, viewportSize.h]);

  const tryLockLandscape = useCallback(async () => {
    try {
      const ori = window.screen?.orientation as unknown as {
        lock?: (o: string) => Promise<void>;
      };
      if (ori?.lock) {
        await ori.lock('landscape');
      }
    } catch {
      // Ignore
    }
  }, []);

  const handleToggleFullscreen = useCallback(async () => {
    soundEngine.playClick();
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen?.();
        await tryLockLandscape();
      } else {
        await document.exitFullscreen?.();
      }
    } catch {
      // Ignore
    }
  }, [tryLockLandscape]);

  const engineRef = useRef<{
    screen: AppScreen;
    gameMode: GameMode;
    matchFormat: MatchFormat;
    rules: RulesMode;
    arena: ArenaMode;
    bestOf: number;
    botDifficulty: BotDifficulty;
    mySlot: PlayerSlot;
    currentTurn: PlayerSlot;
    roundNumber: number;
    scores: Record<PlayerSlot, number>;
    flickCount: number;
    hitCount: number;
    simActive: boolean;
    roundIntroActive: boolean;
    isPaused: boolean;
    matchWinner: PlayerSlot | null;
    roundTransitioning: boolean;
    pens: PenBody[];
    fallenInStrike: PlayerSlot[];
    slowMoUntil: number;
    strikeBuffer: StrikeSnapshot[];
    lastReplayFrames: StrikeSnapshot[];
    replayActive: boolean;
    replayTimer: number | null;
    lastHitSoundAt: number;
    botTimer: number | null;
    roundTimer: number | null;
    introTimer: number | null;
    bannerTimer: number | null;
    banterTimer: number | null;
    fighters: Record<PlayerSlot, LocalFighterConfig>;
    autoFlipPassPlay: boolean;
  }>({
    screen: 'lobby',
    gameMode: 'bot',
    matchFormat: '1v1',
    rules: 'classic',
    arena: 'open_desk',
    bestOf: 3,
    botDifficulty: 'medium',
    mySlot: 'p1',
    currentTurn: 'p1',
    roundNumber: 1,
    scores: { ...EMPTY_SCORES },
    flickCount: 0,
    hitCount: 0,
    simActive: false,
    roundIntroActive: false,
    isPaused: false,
    matchWinner: null,
    roundTransitioning: false,
    pens: createInitialPens(['butterflow', 'achiever'], '1v1'),
    fallenInStrike: [],
    slowMoUntil: 0,
    strikeBuffer: [],
    lastReplayFrames: [],
    replayActive: false,
    replayTimer: null,
    lastHitSoundAt: 0,
    botTimer: null,
    roundTimer: null,
    introTimer: null,
    bannerTimer: null,
    banterTimer: null,
    fighters: INITIAL_FIGHTERS,
    autoFlipPassPlay: true,
  });

  const activeBot =
    BOT_PROFILES.find((b) => b.difficulty === botDifficulty) ?? BOT_PROFILES[1];

  const getLocalPenIds = useCallback(
    (
      format: MatchFormat,
      mode: GameMode,
      diff: BotDifficulty,
      fMap: Record<PlayerSlot, LocalFighterConfig>
    ): string[] => {
      const slots = format === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
      return slots.map((slot, idx) => {
        if (slot === 'p1' || mode === 'pass_and_play') {
          return fMap[slot].penId;
        }
        if (format === '1v1') {
          const prof = BOT_PROFILES.find((b) => b.difficulty === diff) ?? BOT_PROFILES[1];
          return prof.preferredPenId;
        }
        const prof = BOT_PROFILES[(idx - 1) % BOT_PROFILES.length];
        return prof.preferredPenId;
      });
    },
    []
  );

  const showBanner = useCallback(
    (
      text: string,
      subtext: string | null = null,
      durationMs = 1550,
      isRoundIntro = false,
      offerReplay = false
    ) => {
      setBannerState((prev) => ({
        text,
        subtext,
        key: (prev?.key ?? 0) + 1,
        isRoundIntro,
        offerReplay,
      }));
      if (engineRef.current.bannerTimer) clearTimeout(engineRef.current.bannerTimer);
      engineRef.current.bannerTimer = window.setTimeout(() => {
        setBannerState(null);
      }, durationMs);
    },
    []
  );

  const showBanter = useCallback((slot: PlayerSlot, text: string) => {
    setBanterMessage({ slot, text });
    if (engineRef.current.banterTimer) clearTimeout(engineRef.current.banterTimer);
    engineRef.current.banterTimer = window.setTimeout(() => {
      setBanterMessage(null);
    }, 3200);
  }, []);

  const syncFallenMap = useCallback((pens: PenBody[]) => {
    const next: Record<PlayerSlot, boolean> = {
      p1: false,
      p2: false,
      p3: false,
      p4: false,
    };
    for (const p of pens) {
      next[p.id] = p.fallen;
    }
    setFallenSlots(next);
  }, []);

  const getControllableSlot = useCallback((): PlayerSlot | null => {
    const st = engineRef.current;
    if (
      st.screen !== 'playing' ||
      st.isPaused ||
      st.simActive ||
      st.roundIntroActive ||
      st.roundTransitioning ||
      st.replayActive ||
      st.matchWinner
    ) {
      return null;
    }
    if (st.gameMode === 'bot') return st.currentTurn === 'p1' ? 'p1' : null;
    if (st.gameMode === 'pass_and_play') return st.currentTurn;
    return st.currentTurn === st.mySlot ? st.mySlot : null;
  }, []);

  const syncSceneNow = useCallback(() => {
    const scene = sceneRef.current;
    if (!scene) return;
    const st = engineRef.current;
    scene.syncPens(st.pens, getControllableSlot());
  }, [getControllableSlot]);

  const stopRoundIntro = useCallback(() => {
    if (engineRef.current.introTimer) {
      clearTimeout(engineRef.current.introTimer);
      engineRef.current.introTimer = null;
    }
    engineRef.current.roundIntroActive = false;
    setRoundIntroActive(false);
    sceneRef.current?.cancelRoundIntro();
    soundEngine.cancelRoundIntroSfx();
  }, []);

  const startRoundIntro = useCallback(
    (roundNum: number, starter: PlayerSlot, arenaMode: ArenaMode) => {
      const st = engineRef.current;
      if (st.introTimer) clearTimeout(st.introTimer);

      st.roundIntroActive = true;
      setRoundIntroActive(true);
      setAimPreview(null);

      const deskLabel =
        arenaMode === 'school_wall' ? 'SCHOOL WALL' : 'CLASS 10-B, LAST BENCH';
      const starterLabel =
        st.gameMode === 'online'
          ? starter === st.mySlot
            ? 'YOU GO FIRST'
            : `${starter.toUpperCase()} FIRST`
          : starter === 'p1'
          ? 'YOU GO FIRST'
          : `${starter.toUpperCase()} FIRST`;

      showBanner(`ROUND ${roundNum}`, `${starterLabel} · ${deskLabel}`, 2650, true);
      sceneRef.current?.triggerRoundIntro();
      soundEngine.playRoundDeclaration(roundNum);
      if (roundNum === 1) {
        soundEngine.playSchoolBell();
      }
      syncSceneNow();

      st.introTimer = window.setTimeout(() => {
        st.roundIntroActive = false;
        st.introTimer = null;
        setRoundIntroActive(false);
        syncSceneNow();
      }, 2650);
    },
    [showBanner, syncSceneNow]
  );

  const scheduleBotMoveIfNeeded = useCallback(
    (delayMs = 680) => {
      const st = engineRef.current;
      if (
        st.gameMode !== 'bot' ||
        st.screen !== 'playing' ||
        st.currentTurn === 'p1' ||
        st.roundTransitioning ||
        st.replayActive ||
        st.matchWinner
      ) {
        return;
      }

      if (st.botTimer) clearTimeout(st.botTimer);
      st.botTimer = window.setTimeout(() => {
        const cur = engineRef.current;
        if (
          cur.screen !== 'playing' ||
          cur.isPaused ||
          cur.roundIntroActive ||
          cur.currentTurn === 'p1' ||
          cur.roundTransitioning ||
          cur.replayActive ||
          cur.matchWinner
        ) {
          return;
        }
        const activePen = cur.pens.find((p) => p.id === cur.currentTurn);
        if (!activePen || activePen.fallen) return;

        const shot = computeBotShot(
          cur.currentTurn,
          cur.pens,
          cur.botDifficulty,
          cur.rules,
          cur.arena
        );
        applyFlickImpulse(activePen, shot, cur.rules);
        soundEngine.playFlick(shot.power);
        cur.flickCount += 1;
        cur.fallenInStrike = [];
        cur.strikeBuffer = [
          { t: 0, pens: clonePens(cur.pens) },
        ];
        cur.simActive = true;
        setSimRunningUi(true);
        syncSceneNow();
      }, delayMs);
    },
    [syncSceneNow]
  );

  const beginLocalRound = useCallback(
    (roundNum: number, starter: PlayerSlot) => {
      const st = engineRef.current;
      if (st.roundTimer) clearTimeout(st.roundTimer);
      if (st.botTimer) clearTimeout(st.botTimer);

      const penIds = getLocalPenIds(
        st.matchFormat,
        st.gameMode,
        st.botDifficulty,
        st.fighters
      );
      st.pens = createInitialPens(penIds, st.matchFormat);
      st.fallenInStrike = [];
      st.slowMoUntil = 0;
      setIsSlowMoKo(false);
      st.roundNumber = roundNum;
      st.currentTurn = starter;
      st.simActive = false;
      st.roundTransitioning = false;

      syncFallenMap(st.pens);
      setSimRunningUi(false);
      setRoundNumber(roundNum);
      setCurrentTurn(starter);

      if (sceneRef.current) {
        sceneRef.current.clearKnockoutCam();
        sceneRef.current.setViewFlipped(
          st.gameMode === 'pass_and_play' &&
            st.matchFormat === '1v1' &&
            st.autoFlipPassPlay &&
            starter === 'p2'
        );
      }
      syncSceneNow();
      startRoundIntro(roundNum, starter, st.arena);

      if (st.gameMode === 'bot' && starter !== 'p1') {
        scheduleBotMoveIfNeeded(2850);
      }
    },
    [getLocalPenIds, scheduleBotMoveIfNeeded, startRoundIntro, syncFallenMap, syncSceneNow]
  );

  const stopKnockoutReplay = useCallback(() => {
    const st = engineRef.current;
    if (!st.replayActive) return;
    if (st.replayTimer) {
      clearInterval(st.replayTimer);
      st.replayTimer = null;
    }
    st.replayActive = false;
    setIsReplaying(false);
    sceneRef.current?.clearKnockoutCam();

    const finalSnap = st.lastReplayFrames[st.lastReplayFrames.length - 1];
    if (finalSnap) {
      st.pens = clonePens(finalSnap.pens);
      syncFallenMap(st.pens);
      syncSceneNow();
    }

    // If round was waiting to advance in offline mode, advance cleanly now
    if (st.gameMode !== 'online' && !st.matchWinner && st.roundTransitioning) {
      const slots = st.matchFormat === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
      const nextRound = st.roundNumber + 1;
      const starter = slots[(nextRound - 1) % slots.length];
      if (st.roundTimer) clearTimeout(st.roundTimer);
      st.roundTimer = window.setTimeout(() => {
        beginLocalRound(nextRound, starter);
      }, 650);
    }
  }, [beginLocalRound, syncFallenMap, syncSceneNow]);

  const startKnockoutReplay = useCallback(() => {
    const st = engineRef.current;
    if (st.lastReplayFrames.length < 2 || st.replayActive) return;

    if (st.roundTimer) {
      clearTimeout(st.roundTimer);
      st.roundTimer = null;
    }
    if (st.bannerTimer) {
      clearTimeout(st.bannerTimer);
      st.bannerTimer = null;
    }
    setBannerState(null);
    st.replayActive = true;
    setIsReplaying(true);
    soundEngine.playSlowMoWhoosh();

    const frames = st.lastReplayFrames;
    let idx = 0;

    // Trigger KO camera focus toward first fallen snapshot
    const koSnap = frames.find((f) => f.newlyFallen && f.newlyFallen.length > 0);
    if (koSnap && koSnap.newlyFallen) {
      const targetPen = koSnap.pens.find((p) => p.id === koSnap.newlyFallen![0]);
      if (targetPen) {
        sceneRef.current?.triggerKnockoutCam(targetPen.x, targetPen.z, 3.0);
      }
    }

    st.replayTimer = window.setInterval(() => {
      if (idx >= frames.length) {
        stopKnockoutReplay();
        return;
      }
      const snap = frames[idx];
      idx++;
      st.pens = clonePens(snap.pens);
      sceneRef.current?.syncPens(st.pens, null);

      if (snap.collision) {
        soundEngine.playPenHit(snap.collision.intensity);
        sceneRef.current?.triggerCollisionBurst(
          snap.collision.x,
          snap.collision.z,
          snap.collision.intensity
        );
      }
      if (snap.newlyFallen && snap.newlyFallen.length > 0) {
        soundEngine.playFallOff();
      }
    }, 46);
  }, [stopKnockoutReplay]);

  const startLocalMatch = useCallback(() => {
    soundEngine.playClick();
    void tryLockLandscape();
    const st = engineRef.current;
    st.screen = 'playing';
    st.scores = { ...EMPTY_SCORES };
    st.flickCount = 0;
    st.hitCount = 0;
    st.matchWinner = null;
    st.isPaused = false;
    st.lastReplayFrames = [];
    setHasReplay(false);
    setScores({ ...EMPTY_SCORES });
    setMatchStats({ flicks: 0, hits: 0, rounds: 1 });
    setMatchWinner(null);
    setIsPaused(false);
    setBanterMessage(null);
    setScreen('playing');
    sceneRef.current?.setMode('match');
    beginLocalRound(1, 'p1');
  }, [beginLocalRound, tryLockLandscape]);

  const commitShot = useCallback(
    (dirX: number, dirZ: number, power: number, hitOffset: number) => {
      const st = engineRef.current;
      const slot = getControllableSlot();
      if (!slot) return;
      setAimPreview(null);

      st.flickCount += 1;

      if (st.gameMode === 'online') {
        soundEngine.playFlick(power);
        mpRef.current?.sendFlick(dirX, dirZ, power, hitOffset, null);
        return;
      }

      const pen = st.pens.find((p) => p.id === slot);
      if (!pen || pen.fallen) return;
      applyFlickImpulse(
        pen,
        { player: slot, dirX, dirZ, power, hitOffset, skill: null },
        st.rules
      );
      soundEngine.playFlick(power);
      st.fallenInStrike = [];
      st.strikeBuffer = [{ t: 0, pens: clonePens(st.pens) }];
      st.simActive = true;
      setSimRunningUi(true);
      syncSceneNow();
    },
    [getControllableSlot, syncSceneNow]
  );

  useEffect(() => {
    const st = engineRef.current;
    st.screen = screen;
    st.gameMode = gameMode;
    st.matchFormat = matchFormat;
    st.rules = rules;
    st.arena = arena;
    st.bestOf = bestOf;
    st.botDifficulty = botDifficulty;
    st.fighters = fighters;
    st.autoFlipPassPlay = autoFlipPassPlay;

    sceneRef.current?.setArenaMode(arena);
    sceneRef.current?.setShotMode(shotMode);

    if (screen === 'pens') {
      sceneRef.current?.setMode('showcase');
      sceneRef.current?.setShowcasePen(fighters[showcaseSlot]?.penId ?? 'butterflow');
    } else if (screen === 'lobby' || screen === 'online') {
      sceneRef.current?.setMode('lobby');
      sceneRef.current?.setViewFlipped(false);
      const previewPenIds = getLocalPenIds(matchFormat, gameMode, botDifficulty, fighters);
      st.pens = createInitialPens(previewPenIds, matchFormat);
      syncSceneNow();
    } else if (screen === 'playing') {
      sceneRef.current?.setMode('match');
      if (gameMode === 'pass_and_play' && matchFormat === '1v1') {
        sceneRef.current?.setViewFlipped(autoFlipPassPlay && st.currentTurn === 'p2');
      } else {
        sceneRef.current?.setViewFlipped(false);
      }
      syncSceneNow();
    }
  }, [
    screen,
    gameMode,
    matchFormat,
    rules,
    arena,
    bestOf,
    botDifficulty,
    fighters,
    showcaseSlot,
    autoFlipPassPlay,
    shotMode,
    getLocalPenIds,
    syncSceneNow,
  ]);

  // Register online presence when user is idle on lobby/pens/online (without joining a room yet)
  useEffect(() => {
    if (screen === 'playing' || onlineRoom) return;
    const timer = window.setTimeout(() => {
      mpRef.current
        ?.registerPresence({
          name: fighters.p1.name || 'Player',
          avatarId: fighters.p1.avatarId,
          penId: fighters.p1.penId,
        })
        .catch(() => {});
    }, 350);
    return () => clearTimeout(timer);
  }, [
    screen,
    onlineRoom,
    fighters.p1.name,
    fighters.p1.avatarId,
    fighters.p1.penId,
  ]);

  useEffect(() => {
    const mount = canvasMountRef.current;
    if (!mount) return;

    const scene = new PenFightScene(
      mount,
      {
        onAimChange: (preview) => {
          setAimPreview(preview);
          if (engineRef.current.gameMode === 'online') {
            mpRef.current?.sendAim(preview);
          }
        },
        onFlickCommit: (dirX, dirZ, power, hitOffset) => {
          commitShot(dirX, dirZ, power, hitOffset);
        },
      },
      (dt) => {
        const st = engineRef.current;
        if (st.screen !== 'playing' || st.isPaused || !st.simActive || st.replayActive) return;

        const nowMs = performance.now();
        const inSlowMo = nowMs < st.slowMoUntil;
        const effectiveDt = inSlowMo ? dt * 0.32 : dt;
        if (!inSlowMo) {
          setIsSlowMoKo(false);
        }

        const events = stepPhysics(st.pens, effectiveDt, st.rules, st.arena);

        let collisionSnap: StrikeSnapshot['collision'] | undefined;
        if (events.penCollisionIntensity > 0.05) {
          const cx = events.collisionPos?.x ?? st.pens[0]?.x ?? 0;
          const cz = events.collisionPos?.z ?? st.pens[0]?.z ?? 0;
          collisionSnap = { x: cx, z: cz, intensity: events.penCollisionIntensity };
          if (nowMs - st.lastHitSoundAt > 55) {
            st.lastHitSoundAt = nowMs;
            st.hitCount += 1;
            soundEngine.playPenHit(events.penCollisionIntensity);
            scene.triggerCollisionBurst(cx, cz, events.penCollisionIntensity);
          }
        }
        if (events.wallHitIntensity > 0.08 && nowMs - st.lastHitSoundAt > 65) {
          st.lastHitSoundAt = nowMs;
          soundEngine.playWallBounce(events.wallHitIntensity);
        }

        if (events.newlyFallen.length > 0) {
          for (const slot of events.newlyFallen) {
            if (!st.fallenInStrike.includes(slot)) {
              st.fallenInStrike.push(slot);
            }
          }
          soundEngine.playFallOff();
          soundEngine.playSlowMoWhoosh();
          st.slowMoUntil = nowMs + 1250;
          setIsSlowMoKo(true);
          syncFallenMap(st.pens);

          const fallenPen = st.pens.find((p) => p.id === events.newlyFallen[0]);
          if (fallenPen) {
            scene.triggerKnockoutCam(fallenPen.x, fallenPen.z, 1.35);
          }
        }

        // Record replay snapshot (ring capped ~240 frames)
        if (st.strikeBuffer.length < 240) {
          st.strikeBuffer.push({
            t: st.strikeBuffer.length,
            pens: clonePens(st.pens),
            collision: collisionSnap,
            newlyFallen:
              events.newlyFallen.length > 0 ? [...events.newlyFallen] : undefined,
          });
        }

        scene.syncPens(st.pens, getControllableSlot());

        if (st.gameMode !== 'online' && isSimulationSettled(st.pens)) {
          st.simActive = false;
          st.slowMoUntil = 0;
          setIsSlowMoKo(false);
          setSimRunningUi(false);

          const winner = evaluateRoundWinner(st.pens, st.fallenInStrike);

          if (winner) {
            st.roundTransitioning = true;
            if (st.strikeBuffer.length > 4) {
              st.lastReplayFrames = st.strikeBuffer;
              setHasReplay(true);
            }

            if (winner !== 'draw') {
              st.scores[winner] += 1;
              if (winner === 'p1' || st.gameMode === 'pass_and_play') {
                soundEngine.playRoundWin();
              } else {
                soundEngine.playRoundLose();
              }
            } else {
              soundEngine.playRoundLose();
            }
            setScores({ ...st.scores });

            const needed = Math.ceil(st.bestOf / 2);
            const slots =
              st.matchFormat === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
            const champ = slots.find((s) => st.scores[s] >= needed) ?? null;

            if (st.gameMode === 'bot' && st.matchFormat === '1v1') {
              const botProf =
                BOT_PROFILES.find((b) => b.difficulty === st.botDifficulty) ??
                BOT_PROFILES[1];
              const pool = winner === 'p1' ? botProf.loseLines : botProf.winLines;
              showBanter('p2', pool[Math.floor(Math.random() * pool.length)]);
            }

            if (champ) {
              st.matchWinner = champ;
              setMatchStats({
                flicks: st.flickCount,
                hits: st.hitCount,
                rounds: st.roundNumber,
              });
              setMatchWinner(champ);
            } else {
              showBanner(
                winner === 'draw' ? 'TIE · SAME STRIKE' : 'KNOCKOUT',
                winner === 'draw'
                  ? 'BOTH PENS FELL · 0 POINTS'
                  : `${winner.toUpperCase()} TAKES THE ROUND`,
                2350,
                false,
                true
              );
              st.roundTimer = window.setTimeout(() => {
                if (st.replayActive) return;
                const nextRound = st.roundNumber + 1;
                const starter = slots[(nextRound - 1) % slots.length];
                beginLocalRound(nextRound, starter);
              }, 2400);
            }
          } else {
            const nextTurn = getNextStandingTurn(st.pens, st.currentTurn);
            st.currentTurn = nextTurn;
            setCurrentTurn(nextTurn);

            if (st.gameMode === 'bot') {
              if (
                st.matchFormat === '1v1' &&
                events.penCollisionIntensity > 0.2 &&
                Math.random() < 0.45
              ) {
                const botProf =
                  BOT_PROFILES.find((b) => b.difficulty === st.botDifficulty) ??
                  BOT_PROFILES[1];
                showBanter(
                  'p2',
                  botProf.hitLines[Math.floor(Math.random() * botProf.hitLines.length)]
                );
              }
              if (nextTurn !== 'p1') {
                scheduleBotMoveIfNeeded();
              }
            } else if (st.gameMode === 'pass_and_play') {
              if (st.matchFormat === '1v1') {
                scene.setViewFlipped(st.autoFlipPassPlay && nextTurn === 'p2');
              }
              showBanner(
                `PASS TO ${nextTurn.toUpperCase()}`,
                'YOUR FLICK',
                1100
              );
            }
          }
          scene.syncPens(st.pens, getControllableSlot());
        }
      }
    );

    sceneRef.current = scene;
    scene.setForceRotated(window.innerHeight > window.innerWidth);
    syncSceneNow();

    return () => {
      if (engineRef.current.botTimer) clearTimeout(engineRef.current.botTimer);
      if (engineRef.current.roundTimer) clearTimeout(engineRef.current.roundTimer);
      if (engineRef.current.introTimer) clearTimeout(engineRef.current.introTimer);
      if (engineRef.current.replayTimer) clearInterval(engineRef.current.replayTimer);
      soundEngine.cancelRoundIntroSfx();
      scene.dispose();
      sceneRef.current = null;
    };
  }, [
    beginLocalRound,
    commitShot,
    getControllableSlot,
    scheduleBotMoveIfNeeded,
    showBanner,
    showBanter,
    syncFallenMap,
    syncSceneNow,
  ]);

  useEffect(() => {
    const mp = new MultiplayerClient({
      onConnected: () => setOnlineError(null),
      onDisconnected: () => {},
      onPresenceOffer: (offer) => {
        setPresenceOffer(offer);
      },
      onOfferCancelled: (offerId) => {
        setPresenceOffer((cur) => (cur?.offerId === offerId ? null : cur));
      },
      onJoinedRoom: (slot, state) => {
        setOnlineError(null);
        setPresenceOffer(null);
        setMySlot(slot);
        engineRef.current.mySlot = slot;
        setOnlineRoom(state);
        setGameMode('online');
        engineRef.current.gameMode = 'online';
        setMatchFormat(state.format);
        engineRef.current.matchFormat = state.format;
        setRules(state.rules);
        setArena(state.arena);
        setBestOf(state.bestOf);

        if (state.phase === 'waiting') {
          setScreen('online');
        } else if (state.phase === 'playing') {
          const st = engineRef.current;
          st.screen = 'playing';
          st.pens = state.pens;
          st.currentTurn = state.currentTurn;
          st.roundNumber = state.roundNumber;
          st.rules = state.rules;
          st.arena = state.arena;
          st.bestOf = state.bestOf;
          st.flickCount = 0;
          st.hitCount = 0;
          setCurrentTurn(state.currentTurn);
          setRoundNumber(state.roundNumber);
          setScores({
            p1: state.players.p1.score,
            p2: state.players.p2?.score ?? 0,
            p3: state.players.p3?.score ?? 0,
            p4: state.players.p4?.score ?? 0,
          });
          syncFallenMap(state.pens);
          setMatchWinner(state.matchWinner);
          setScreen('playing');
          sceneRef.current?.setMode('match');
          syncSceneNow();
          startRoundIntro(state.roundNumber, state.currentTurn, state.arena);
        }
      },
      onRoomState: (state) => {
        setOnlineRoom(state);
        const st = engineRef.current;
        const wasWaiting = st.screen !== 'playing';
        const wasMatchOver = Boolean(st.matchWinner);
        st.matchFormat = state.format;
        st.rules = state.rules;
        st.arena = state.arena;
        st.bestOf = state.bestOf;
        setMatchFormat(state.format);
        setRules(state.rules);
        setArena(state.arena);
        setBestOf(state.bestOf);

        if (
          state.phase === 'playing' ||
          state.phase === 'round_over' ||
          state.phase === 'match_over'
        ) {
          st.simActive = false;
          st.slowMoUntil = 0;
          setIsSlowMoKo(false);
          setSimRunningUi(false);
          st.pens = state.pens;
          st.currentTurn = state.currentTurn;
          st.roundNumber = state.roundNumber;
          st.matchWinner = state.matchWinner;
          setCurrentTurn(state.currentTurn);
          setRoundNumber(state.roundNumber);
          setScores({
            p1: state.players.p1.score,
            p2: state.players.p2?.score ?? 0,
            p3: state.players.p3?.score ?? 0,
            p4: state.players.p4?.score ?? 0,
          });
          syncFallenMap(state.pens);
          setMatchStats({
            flicks: st.flickCount,
            hits: st.hitCount,
            rounds: state.roundNumber,
          });
          setMatchWinner(state.matchWinner);

          if ((wasWaiting || wasMatchOver) && state.phase === 'playing') {
            st.screen = 'playing';
            setScreen('playing');
            sceneRef.current?.setMode('match');
            syncSceneNow();
            startRoundIntro(state.roundNumber, state.currentTurn, state.arena);
          } else if (state.phase === 'round_over' && state.roundWinner) {
            stopRoundIntro();
            if (st.strikeBuffer.length > 4) {
              st.lastReplayFrames = st.strikeBuffer;
              setHasReplay(true);
            }
            if (state.roundWinner === 'draw') {
              soundEngine.playRoundLose();
              showBanner(
                'TIE · SAME STRIKE',
                'BOTH PENS FELL · 0 POINTS',
                2200,
                false,
                true
              );
            } else {
              if (state.roundWinner === st.mySlot) soundEngine.playRoundWin();
              else soundEngine.playRoundLose();
              const winName =
                state.players[state.roundWinner]?.name.toUpperCase() ??
                state.roundWinner.toUpperCase();
              showBanner(
                'KNOCKOUT',
                `${winName} TAKES ROUND ${state.roundNumber}`,
                2200,
                false,
                true
              );
            }
          } else if (
            state.phase === 'playing' &&
            state.roundNumber > 1 &&
            state.pens.every((p) => p.vx === 0 && p.vz === 0 && !p.fallen)
          ) {
            syncSceneNow();
            startRoundIntro(state.roundNumber, state.currentTurn, state.arena);
          }
          syncSceneNow();
        }
      },
      onFlickExecuted: (pens) => {
        const st = engineRef.current;
        stopRoundIntro();
        setBannerState(null);
        st.pens = pens;
        st.strikeBuffer = [{ t: 0, pens: clonePens(pens) }];
        st.simActive = true;
        setSimRunningUi(true);
        setAimPreview(null);
        sceneRef.current?.showRemoteAim(null, null);
        syncSceneNow();
      },
      onPhysicsSync: (pens, events) => {
        const st = engineRef.current;
        st.pens = pens;

        let collisionSnap: StrikeSnapshot['collision'] | undefined;
        if (events.penCollisionIntensity > 0.05) {
          const cx = events.collisionPos?.x ?? pens[0]?.x ?? 0;
          const cz = events.collisionPos?.z ?? pens[0]?.z ?? 0;
          collisionSnap = { x: cx, z: cz, intensity: events.penCollisionIntensity };
          st.hitCount += 1;
          soundEngine.playPenHit(events.penCollisionIntensity);
          sceneRef.current?.triggerCollisionBurst(
            cx,
            cz,
            events.penCollisionIntensity
          );
        }
        if (events.newlyFallen.length > 0) {
          soundEngine.playFallOff();
          soundEngine.playSlowMoWhoosh();
          st.slowMoUntil = performance.now() + 1250;
          setIsSlowMoKo(true);
          syncFallenMap(pens);
          const fallenPen = pens.find((p) => p.id === events.newlyFallen[0]);
          if (fallenPen) {
            sceneRef.current?.triggerKnockoutCam(fallenPen.x, fallenPen.z, 1.35);
          }
        }
        if (st.strikeBuffer.length < 240) {
          st.strikeBuffer.push({
            t: st.strikeBuffer.length,
            pens: clonePens(pens),
            collision: collisionSnap,
            newlyFallen:
              events.newlyFallen.length > 0 ? [...events.newlyFallen] : undefined,
          });
        }
        syncSceneNow();
      },
      onRemoteAim: (preview) => {
        const st = engineRef.current;
        if (!preview || !preview.active) {
          sceneRef.current?.showRemoteAim(null, null);
          return;
        }
        const pen = st.pens.find((p) => p.id === preview.player) ?? null;
        sceneRef.current?.showRemoteAim(preview, pen);
      },
      onRemoteEmote: (slot, text) => {
        showBanter(slot, text);
      },
      onError: (msg) => {
        setOnlineError(msg);
      },
    });
    mpRef.current = mp;

    const params = new URLSearchParams(window.location.search);
    const roomParam = params.get('room');
    if (roomParam) {
      setJoinCodeInput(roomParam.toUpperCase());
      setGameMode('online');
      setScreen('online');
    }

    return () => {
      mp.disconnect();
    };
  }, [showBanner, showBanter, startRoundIntro, stopRoundIntro, syncFallenMap, syncSceneNow]);

  const handleToggleMute = () => {
    const next = !isMuted;
    soundEngine.setMuted(next);
    setIsMuted(next);
  };

  const handleToggleAmbient = () => {
    const next = !ambientEnabled;
    soundEngine.setAmbientEnabled(next);
    setAmbientEnabled(next);
  };

  const handleUpdateFighter = (slot: PlayerSlot, patch: Partial<LocalFighterConfig>) => {
    setFighters((prev) => ({
      ...prev,
      [slot]: { ...prev[slot], ...patch },
    }));
  };

  const handleCreateOnlineRoom = async () => {
    setOnlineError(null);
    try {
      await mpRef.current?.createRoom({
        name: fighters.p1.name || 'Player 1',
        avatarId: fighters.p1.avatarId,
        penId: fighters.p1.penId,
        format: matchFormat,
        rules,
        arena,
        bestOf,
      });
    } catch {
      setOnlineError('Connection failed. Please try again.');
    }
  };

  const handleJoinOnlineRoom = async (code: string) => {
    setOnlineError(null);
    try {
      await mpRef.current?.joinRoom({
        roomCode: code.trim().toUpperCase(),
        name: fighters.p1.name || 'Player 2',
        avatarId: fighters.p1.avatarId,
        penId: fighters.p1.penId,
      });
    } catch {
      setOnlineError('Could not join room.');
    }
  };

  const handleLeaveOnline = () => {
    mpRef.current?.leaveRoom();
    setOnlineRoom(null);
    setOnlineError(null);
  };

  const handleExitMatch = () => {
    if (engineRef.current.botTimer) clearTimeout(engineRef.current.botTimer);
    if (engineRef.current.roundTimer) clearTimeout(engineRef.current.roundTimer);
    if (engineRef.current.replayTimer) clearInterval(engineRef.current.replayTimer);
    stopRoundIntro();
    if (gameMode === 'online') handleLeaveOnline();
    engineRef.current.simActive = false;
    engineRef.current.replayActive = false;
    setIsReplaying(false);
    setSimRunningUi(false);
    engineRef.current.isPaused = false;
    engineRef.current.matchWinner = null;
    setIsPaused(false);
    setMatchWinner(null);
    setBannerState(null);
    sceneRef.current?.clearKnockoutCam();
    setScreen('lobby');
  };

  const activePlayerSlot: PlayerSlot =
    gameMode === 'online' ? mySlot : currentTurn;
  const canShootNow =
    screen === 'playing' &&
    !isPaused &&
    !simRunningUi &&
    !roundIntroActive &&
    !isReplaying &&
    !matchWinner &&
    (gameMode === 'pass_and_play' ||
      (gameMode === 'bot' && currentTurn === 'p1') ||
      (gameMode === 'online' && currentTurn === mySlot));

  const hudPlayers: HudPlayerInfo[] = useMemo(() => {
    if (gameMode === 'online' && onlineRoom) {
      const slots =
        onlineRoom.format === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
      return slots.map((slot) => {
        const p = onlineRoom.players[slot];
        return {
          slot,
          name: p?.name ?? slot.toUpperCase(),
          avatarId: p?.avatarId ?? 'arjun',
          penId: p?.penId ?? 'butterflow',
          score: p?.score ?? 0,
          fallen: fallenSlots[slot],
          isBot: p?.isBot,
        };
      });
    }

    const slots =
      matchFormat === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
    return slots.map((slot, idx) => {
      if (slot === 'p1' || gameMode === 'pass_and_play') {
        const f = fighters[slot];
        return {
          slot,
          name: f.name || slot.toUpperCase(),
          avatarId: f.avatarId,
          penId: f.penId,
          score: scores[slot],
          fallen: fallenSlots[slot],
        };
      }
      const prof =
        matchFormat === '1v1'
          ? activeBot
          : BOT_PROFILES[(idx - 1) % BOT_PROFILES.length];
      return {
        slot,
        name: matchFormat === '1v1v1v1' ? `${prof.name} (Bot)` : prof.name,
        avatarId: prof.avatarId,
        penId: prof.preferredPenId,
        score: scores[slot],
        fallen: fallenSlots[slot],
        isBot: true,
      };
    });
  }, [gameMode, onlineRoom, matchFormat, fighters, scores, fallenSlots, activeBot]);

  const stageStyle: React.CSSProperties = isPortrait
    ? {
        position: 'fixed',
        top: '50%',
        left: '50%',
        width: `${viewportSize.h}px`,
        height: `${viewportSize.w}px`,
        transform: 'translate(-50%, -50%) rotate(90deg)',
        transformOrigin: 'center center',
      }
    : {
        position: 'relative',
        width: '100%',
        height: '100%',
      };

  return (
    <div className="fixed inset-0 overflow-hidden bg-[#0f171b]">
      <div
        ref={stageRootRef}
        style={stageStyle}
        className="overflow-hidden bg-[#0f171b]"
      >
        <div ref={canvasMountRef} className="absolute inset-0 h-full w-full" />

        {screen !== 'playing' ? (
          <LobbyOverlay
            screen={screen}
            setScreen={(s) => {
              soundEngine.playClick();
              setScreen(s);
            }}
            gameMode={gameMode}
            setGameMode={(m) => {
              soundEngine.playClick();
              setGameMode(m);
            }}
            matchFormat={matchFormat}
            setMatchFormat={(f) => {
              soundEngine.playClick();
              setMatchFormat(f);
            }}
            rules={rules}
            setRules={(r) => {
              soundEngine.playClick();
              setRules(r);
            }}
            arena={arena}
            setArena={(a) => {
              soundEngine.playClick();
              setArena(a);
            }}
            bestOf={bestOf}
            setBestOf={(b) => {
              soundEngine.playClick();
              setBestOf(b);
            }}
            botDifficulty={botDifficulty}
            setBotDifficulty={(d) => {
              soundEngine.playClick();
              setBotDifficulty(d);
            }}
            fighters={fighters}
            onUpdateFighter={(slot, patch) => {
              if (patch.penId) soundEngine.playClick();
              handleUpdateFighter(slot, patch);
              if (patch.penId && onlineRoom && slot === 'p1') {
                mpRef.current?.selectPen(patch.penId);
              }
            }}
            showcaseSlot={showcaseSlot}
            setShowcaseSlot={setShowcaseSlot}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            ambientEnabled={ambientEnabled}
            onToggleAmbient={handleToggleAmbient}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            compactLandscape={compactLandscape}
            onStartLocalMatch={startLocalMatch}
            onlineRoom={onlineRoom}
            mySlot={mySlot}
            onlineError={onlineError}
            joinCodeInput={joinCodeInput}
            setJoinCodeInput={setJoinCodeInput}
            onCreateOnlineRoom={handleCreateOnlineRoom}
            onJoinOnlineRoom={handleJoinOnlineRoom}
            onLeaveOnlineRoom={handleLeaveOnline}
            onUpdateOnlineSettings={(opts) => {
              soundEngine.playClick();
              mpRef.current?.updateSettings(opts);
            }}
            onStartOnlinePartyMatch={() => {
              soundEngine.playClick();
              mpRef.current?.startPartyMatch();
            }}
            presenceOffer={presenceOffer}
            onAcceptPresenceOffer={(offerId) => {
              soundEngine.playClick();
              mpRef.current?.acceptMatchOffer(offerId);
            }}
            onDeclinePresenceOffer={(offerId) => {
              soundEngine.playClick();
              mpRef.current?.declineMatchOffer(offerId);
              setPresenceOffer(null);
            }}
          />
        ) : (
          <MatchHud
            gameMode={gameMode}
            mySlot={mySlot}
            currentTurn={currentTurn}
            canShootNow={canShootNow}
            roundNumber={roundNumber}
            bestOf={bestOf}
            arena={arena}
            players={hudPlayers}
            bannerText={bannerState?.text ?? null}
            bannerSubtext={bannerState?.subtext ?? null}
            bannerKey={bannerState?.key ?? 0}
            isRoundIntro={Boolean(bannerState?.isRoundIntro)}
            isSlowMoKo={isSlowMoKo}
            isReplaying={isReplaying}
            hasReplay={hasReplay}
            canOfferReplayBanner={Boolean(bannerState?.offerReplay)}
            onStartReplay={() => {
              soundEngine.playClick();
              startKnockoutReplay();
            }}
            onStopReplay={() => {
              soundEngine.playClick();
              stopKnockoutReplay();
            }}
            banterMessage={banterMessage}
            aimPreview={aimPreview}
            shotMode={shotMode}
            onChangeShotMode={(mode) => {
              soundEngine.playClick();
              setShotMode(mode);
              sceneRef.current?.setShotMode(mode);
            }}
            cameraPreset={cameraPreset}
            onChangeCamera={(preset) => {
              soundEngine.playClick();
              setCameraPreset(preset);
              sceneRef.current?.setCameraPreset(preset);
            }}
            autoFlipPassPlay={autoFlipPassPlay}
            onToggleAutoFlip={() => {
              soundEngine.playClick();
              setAutoFlipPassPlay((v) => !v);
            }}
            isMuted={isMuted}
            onToggleMute={handleToggleMute}
            ambientEnabled={ambientEnabled}
            onToggleAmbient={handleToggleAmbient}
            isFullscreen={isFullscreen}
            onToggleFullscreen={handleToggleFullscreen}
            compactLandscape={compactLandscape}
            stageSize={{ w: stageW, h: stageH }}
            isPaused={isPaused}
            onTogglePause={() => {
              soundEngine.playClick();
              setIsPaused((prev) => {
                const next = !prev;
                engineRef.current.isPaused = next;
                return next;
              });
            }}
            onRestartMatch={startLocalMatch}
            onExitMatch={handleExitMatch}
            matchWinner={matchWinner}
            matchStats={matchStats}
            onRematch={() => {
              soundEngine.playClick();
              if (gameMode === 'online') mpRef.current?.requestRematch();
              else startLocalMatch();
            }}
            onSendEmote={(text) => {
              soundEngine.playClick();
              if (gameMode === 'online') {
                mpRef.current?.sendEmote(text);
              } else {
                showBanter(activePlayerSlot, text);
              }
            }}
            roomCode={gameMode === 'online' ? onlineRoom?.roomCode : undefined}
          />
        )}
      </div>
    </div>
  );
}
