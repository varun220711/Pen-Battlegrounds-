import React, { useEffect, useState } from 'react';
import {
  Film,
  FlipVertical2,
  Maximize2,
  MessageSquare,
  Minimize2,
  Pause,
  Play,
  RotateCcw,
  Settings,
  SkipForward,
  Trophy,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { getAvatarSpec, getPenSpec, QUICK_EMOTES } from '../game/pens';
import {
  AimPreview,
  ArenaMode,
  CameraPreset,
  GameMode,
  PlayerSlot,
  ShotMode,
} from '../game/types';

export interface HudPlayerInfo {
  slot: PlayerSlot;
  name: string;
  avatarId: string;
  penId: string;
  score: number;
  fallen?: boolean;
  isBot?: boolean;
}

const SLOT_PIPS_FILL: Record<PlayerSlot, string> = {
  p1: 'fill-[#22c55e] stroke-[#22c55e]',
  p2: 'fill-[#f59e0b] stroke-[#f59e0b]',
  p3: 'fill-[#38bdf8] stroke-[#38bdf8]',
  p4: 'fill-[#fb7185] stroke-[#fb7185]',
};

const SLOT_ACCENT_BG: Record<PlayerSlot, string> = {
  p1: 'bg-[#22c55e]',
  p2: 'bg-[#f59e0b]',
  p3: 'bg-[#38bdf8]',
  p4: 'bg-[#fb7185]',
};

interface MatchHudProps {
  gameMode: GameMode;
  mySlot: PlayerSlot;
  currentTurn: PlayerSlot;
  canShootNow: boolean;
  roundNumber: number;
  bestOf: number;
  arena: ArenaMode;
  players: HudPlayerInfo[];
  bannerText: string | null;
  bannerSubtext: string | null;
  bannerKey: number;
  isRoundIntro: boolean;
  isSlowMoKo: boolean;
  isReplaying: boolean;
  hasReplay: boolean;
  canOfferReplayBanner: boolean;
  onStartReplay: () => void;
  onStopReplay: () => void;
  banterMessage: { slot: PlayerSlot; text: string } | null;
  aimPreview: AimPreview | null;
  shotMode: ShotMode;
  onChangeShotMode: (mode: ShotMode) => void;
  cameraPreset: CameraPreset;
  onChangeCamera: (preset: CameraPreset) => void;
  autoFlipPassPlay: boolean;
  onToggleAutoFlip: () => void;
  isMuted: boolean;
  onToggleMute: () => void;
  ambientEnabled: boolean;
  onToggleAmbient: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  compactLandscape: boolean;
  stageSize: { w: number; h: number };
  isPaused: boolean;
  onTogglePause: () => void;
  onRestartMatch: () => void;
  onExitMatch: () => void;
  matchWinner: PlayerSlot | null;
  matchStats: { flicks: number; hits: number; rounds: number };
  onRematch: () => void;
  onSendEmote: (text: string) => void;
  roomCode?: string;
}

const DiamondPips: React.FC<{
  total: number;
  filled: number;
  colorClass: string;
}> = ({ total, filled, colorClass }) => (
  <div className="flex items-center gap-0.5" aria-label={`${filled} of ${total} rounds won`}>
    {Array.from({ length: total }).map((_, i) => {
      const won = i < filled;
      return (
        <svg key={i} viewBox="0 0 12 12" className="h-2.5 w-2.5" aria-hidden="true">
          <polygon
            points="6,1 11,6 6,11 1,6"
            className={won ? colorClass : 'fill-transparent stroke-[#e8dfc8]/45'}
            strokeWidth="1.4"
          />
        </svg>
      );
    })}
  </div>
);

export const MatchHud: React.FC<MatchHudProps> = ({
  gameMode,
  mySlot,
  currentTurn,
  canShootNow,
  roundNumber,
  bestOf,
  arena,
  players,
  bannerText,
  bannerSubtext,
  bannerKey,
  isRoundIntro,
  isSlowMoKo,
  isReplaying,
  hasReplay,
  canOfferReplayBanner,
  onStartReplay,
  onStopReplay,
  banterMessage,
  aimPreview,
  shotMode,
  onChangeShotMode,
  cameraPreset,
  onChangeCamera,
  autoFlipPassPlay,
  onToggleAutoFlip,
  isMuted,
  onToggleMute,
  ambientEnabled,
  onToggleAmbient,
  isFullscreen,
  onToggleFullscreen,
  compactLandscape,
  stageSize,
  isPaused,
  onTogglePause,
  onRestartMatch,
  onExitMatch,
  matchWinner,
  matchStats,
  onRematch,
  onSendEmote,
  roomCode,
}) => {
  const [chatOpen, setChatOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);

  const winsNeeded = Math.ceil(bestOf / 2);
  const activePlayerInfo = players.find((p) => p.slot === currentTurn) ?? players[0];
  const winnerInfo = matchWinner ? players.find((p) => p.slot === matchWinner) : null;
  const banterInfo = banterMessage
    ? players.find((p) => p.slot === banterMessage.slot) ?? players[0]
    : null;

  useEffect(() => {
    if (!isPaused) setSettingsOpen(false);
  }, [isPaused]);

  // Keyboard shortcuts matching PC controls (F = Flick, S = Shove, V = Top View, Esc = Pause)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
        return;
      }
      const key = e.key.toLowerCase();
      if (key === 'f') {
        onChangeShotMode('flick');
        if (cameraPreset === 'top') onChangeCamera('side');
      } else if (key === 's') {
        onChangeShotMode('shove');
        if (cameraPreset === 'top') onChangeCamera('side');
      } else if (key === 'v') {
        onChangeCamera(cameraPreset === 'top' ? 'side' : 'top');
      } else if (key === 'escape' && !matchWinner) {
        onTogglePause();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [cameraPreset, matchWinner, onChangeCamera, onChangeShotMode, onTogglePause]);

  let turnTitle = '';
  const turnSub = `ROUND ${roundNumber}${roomCode ? ` · ${roomCode}` : ''}`;
  if (isReplaying) {
    turnTitle = 'KNOCKOUT REPLAY';
  } else if (gameMode === 'online') {
    turnTitle =
      currentTurn === mySlot
        ? 'YOUR FLICK'
        : `${(activePlayerInfo?.name ?? 'OPPONENT').toUpperCase()}'S FLICK`;
  } else if (gameMode === 'bot') {
    turnTitle =
      currentTurn === 'p1'
        ? 'YOUR FLICK'
        : `${(activePlayerInfo?.name ?? 'BOT').toUpperCase()}'S FLICK`;
  } else {
    turnTitle = `${(activePlayerInfo?.name ?? 'P1').toUpperCase()}'S FLICK`;
  }

  const aimPercent = aimPreview ? Math.round(aimPreview.power * 100) : 0;
  const aimSpinLabel =
    shotMode === 'shove'
      ? 'STRAIGHT SHOVE'
      : aimPreview && Math.abs(aimPreview.hitOffset) > 0.38
      ? 'BIG SPIN'
      : aimPreview && Math.abs(aimPreview.hitOffset) > 0.14
      ? 'SPIN'
      : 'CENTER HIT';

  const readoutLeft = aimPreview?.screenX
    ? Math.max(48, Math.min(stageSize.w - 92, aimPreview.screenX))
    : stageSize.w * 0.3;
  const readoutTop = aimPreview?.screenY
    ? Math.max(66, Math.min(stageSize.h - 92, aimPreview.screenY + 18))
    : stageSize.h * 0.62;

  const isTopViewActive = cameraPreset === 'top';
  const showLetterbox = (isRoundIntro || isSlowMoKo || isReplaying) && !isPaused && !matchWinner;
  const isFourPlayer = players.length > 2;
  const leftPlayers = isFourPlayer ? players.slice(0, 2) : players.slice(0, 1);
  const rightPlayers = isFourPlayer ? players.slice(2, 4) : players.slice(1, 2);

  const renderPlayerCard = (p: HudPlayerInfo, alignRight = false) => {
    const isActive = currentTurn === p.slot && !p.fallen && !isReplaying;
    const avatar = getAvatarSpec(p.avatarId);
    const compactCard = isFourPlayer || compactLandscape;
    return (
      <div
        key={p.slot}
        className={`pointer-events-auto relative rounded-[2px] border bg-[#101a1f]/90 shadow-md transition-opacity ${
          isFourPlayer
            ? 'min-w-[116px] sm:min-w-[155px] max-w-[190px]'
            : 'min-w-[160px] sm:min-w-[220px] max-w-[260px]'
        } ${isActive ? 'border-[#e8dfc8]/45' : 'border-[#e8dfc8]/15'} ${
          p.fallen ? 'opacity-45 grayscale' : ''
        }`}
      >
        <div
          className={`flex items-center gap-2 px-2 py-1 ${
            alignRight ? 'justify-end' : ''
          }`}
        >
          {!alignRight && (
            <img
              src={avatar.imageUrl}
              alt={p.name}
              referrerPolicy="no-referrer"
              className={`rounded-[2px] object-cover shrink-0 border border-[#e8dfc8]/20 ${
                compactCard ? 'h-7 w-7' : 'h-9 w-9'
              }`}
            />
          )}

          <div className={`min-w-0 flex-1 ${alignRight ? 'text-right' : ''}`}>
            <div
              className={`flex items-center gap-1.5 ${
                alignRight ? 'justify-end' : ''
              }`}
            >
              {alignRight && (
                <DiamondPips
                  total={winsNeeded}
                  filled={p.score}
                  colorClass={SLOT_PIPS_FILL[p.slot]}
                />
              )}
              <span
                className={`font-display font-extrabold tracking-wide text-[#f3efe2] uppercase truncate leading-none ${
                  isFourPlayer ? 'text-xs sm:text-sm' : 'text-sm sm:text-base'
                }`}
              >
                {p.name}
              </span>
              {!alignRight && (
                <DiamondPips
                  total={winsNeeded}
                  filled={p.score}
                  colorClass={SLOT_PIPS_FILL[p.slot]}
                />
              )}
            </div>
            <div className="mt-0.5 text-[10px] font-medium text-[#b9c4c8] truncate">
              {getPenSpec(p.penId).shortName}
            </div>
          </div>

          {alignRight && (
            <img
              src={avatar.imageUrl}
              alt={p.name}
              referrerPolicy="no-referrer"
              className={`rounded-[2px] object-cover shrink-0 border border-[#e8dfc8]/20 ${
                compactCard ? 'h-7 w-7' : 'h-9 w-9'
              }`}
            />
          )}
        </div>
        <div
          className={`h-[2px] w-full transition-opacity ${SLOT_ACCENT_BG[p.slot]} ${
            isActive ? 'opacity-100' : 'opacity-50'
          }`}
        />
      </div>
    );
  };

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between overflow-hidden ${
        compactLandscape ? 'p-2.5' : 'p-4'
      }`}
    >
      {/* CINEMATIC TOP & BOTTOM LETTERBOX BARS (Round Intro / Slow-Mo KO / Replay) */}
      <div
        className={`pointer-events-none absolute inset-x-0 top-0 -z-10 bg-[#080e11]/95 border-b border-[#e8dfc8]/10 transition-all duration-300 ease-out ${
          showLetterbox
            ? compactLandscape
              ? 'h-[54px] opacity-100'
              : 'h-[74px] opacity-100'
            : 'h-0 opacity-0'
        }`}
      />
      <div
        className={`pointer-events-none absolute inset-x-0 bottom-0 -z-10 bg-[#080e11]/95 border-t border-[#e8dfc8]/10 transition-all duration-300 ease-out ${
          showLetterbox
            ? compactLandscape
              ? 'h-[48px] opacity-100'
              : 'h-[66px] opacity-100'
            : 'h-0 opacity-0'
        }`}
      />

      {/* TOP PLAYER HUD & CENTER PAUSE */}
      <div className="w-full flex items-start justify-between gap-2">
        <div className="flex items-start gap-1.5 flex-wrap">
          {leftPlayers.map((p) => renderPlayerCard(p, false))}
        </div>

        {/* TOP-CENTER: Turn Indicator + Pause Button */}
        <div className="flex flex-col items-center gap-1 shrink-0 pt-0.5">
          <div className="text-center leading-none">
            <div className="font-display text-sm sm:text-xl font-extrabold tracking-wider text-[#f3efe2] uppercase drop-shadow-[0_2px_6px_rgba(0,0,0,0.85)] whitespace-nowrap">
              {canShootNow || !bannerText ? turnTitle : `ROUND ${roundNumber}`}
            </div>
            <div className="mt-0.5 font-mono-nums text-[9px] sm:text-[10px] font-semibold tracking-widest text-[#e8dfc8]/80 uppercase">
              {turnSub} · {arena === 'school_wall' ? 'SCHOOL WALL' : 'LAST BENCH'}
            </div>
          </div>

          <button
            onClick={onTogglePause}
            aria-label="Pause match"
            className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d] active:scale-95 transition-transform"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
        </div>

        {/* TOP-RIGHT: Opponent Cards + Banter Speech Card */}
        <div className="relative flex flex-col items-end">
          <div className="flex items-start justify-end gap-1.5 flex-wrap">
            {rightPlayers.map((p) => renderPlayerCard(p, true))}
          </div>

          {banterMessage && banterInfo && (
            <div className="pointer-events-none mt-2 flex items-center gap-2.5 w-56 sm:w-68 rounded-[2px] border border-[#101a1f]/25 bg-[#f7f3e8] px-2.5 py-2 text-[#101a1f] shadow-xl animate-panel-in">
              <img
                src={getAvatarSpec(banterInfo.avatarId).imageUrl}
                alt=""
                referrerPolicy="no-referrer"
                className="h-8 w-8 rounded-[2px] object-cover shrink-0 border border-[#101a1f]/15"
              />
              <div className="min-w-0">
                <div className="font-display text-[10px] font-extrabold uppercase tracking-wider text-[#5a666c] leading-none">
                  {banterInfo.name}
                </div>
                <div className="mt-0.5 text-[11px] sm:text-xs font-semibold text-[#101a1f] leading-snug">
                  {banterMessage.text}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* SLOW-MO / REPLAY TOP-LEFT TAG */}
      {(isSlowMoKo || isReplaying) && !isPaused && !matchWinner && (
        <div className="pointer-events-auto absolute left-4 top-20 z-20 flex items-center gap-2 rounded-[2px] border border-[#e07a1f]/75 bg-[#101a1f]/92 px-3 py-1.5 text-xs font-bold uppercase tracking-wider text-[#fbbf24] shadow-lg">
          <Film className="h-3.5 w-3.5 text-[#e07a1f]" />
          <span>{isReplaying ? 'KO Replay · 0.35× Slow-Mo' : 'Slow-Motion Knockout'}</span>
          {isReplaying && (
            <button
              onClick={onStopReplay}
              className="ml-1 flex items-center gap-1 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] px-2 py-0.5 font-display text-[11px] font-extrabold text-white"
            >
              <SkipForward className="h-3 w-3" />
              Skip
            </button>
          )}
        </div>
      )}

      {/* DYNAMIC POWER PERCENTAGE READOUT NEAR AIMING POINT */}
      {aimPreview && aimPreview.active && !isPaused && !matchWinner && !isReplaying && (
        <div
          style={{
            left: `${readoutLeft}px`,
            top: `${readoutTop}px`,
            transform: 'translate(-50%, 0)',
          }}
          className="pointer-events-none absolute z-10 text-center"
        >
          <div className="font-display text-2xl sm:text-3xl font-extrabold leading-none text-[#fbbf24] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)] tabular-nums">
            {aimPercent}%
          </div>
          <div className="mt-0.5 font-display text-[10px] sm:text-[11px] font-extrabold tracking-wider text-[#fbbf24] uppercase drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)]">
            {aimSpinLabel}
          </div>
        </div>
      )}

      {/* CINEMATIC ROUND INTRODUCTION / KNOCKOUT / TIE BANNER */}
      {bannerText && !matchWinner && !isPaused && !isReplaying && (
        <div
          key={bannerKey}
          className={`mx-auto my-auto text-center px-4 ${
            isRoundIntro ? 'pointer-events-none animate-round-intro' : 'animate-panel-in'
          }`}
        >
          <div
            className={`pointer-events-none font-display font-extrabold tracking-tight text-[#f3efe2] uppercase leading-none drop-shadow-[0_6px_26px_rgba(0,0,0,0.95)] ${
              compactLandscape ? 'text-5xl' : 'text-7xl sm:text-8xl'
            }`}
          >
            {bannerText}
          </div>
          {bannerSubtext && (
            <div className="pointer-events-none mt-1.5 font-mono-nums text-[10px] sm:text-xs font-bold tracking-[0.22em] text-[#fbbf24] uppercase drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
              {bannerSubtext}
            </div>
          )}

          {canOfferReplayBanner && hasReplay && (
            <button
              onClick={onStartReplay}
              className="pointer-events-auto mt-3 inline-flex items-center gap-1.5 rounded-[2px] border border-[#e8dfc8]/30 bg-[#e07a1f] hover:bg-[#c86512] px-4 py-1.5 font-display text-sm font-extrabold tracking-wider text-white uppercase shadow-xl active:scale-95"
            >
              <Film className="h-4 w-4" />
              KO Replay
            </button>
          )}
        </div>
      )}

      {/* BOTTOM BAR: Center [FLICK | SHOVE | TOP VIEW] + Corner Utilities */}
      <div className="w-full relative flex items-end justify-center pb-0.5">
        <div className="pointer-events-auto flex items-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 p-0.5 shadow-xl">
          <button
            onClick={() => {
              onChangeShotMode('flick');
              if (isTopViewActive) onChangeCamera('side');
            }}
            className={`flex items-center gap-1.5 rounded-[1px] font-display font-extrabold tracking-wider uppercase transition-colors whitespace-nowrap ${
              compactLandscape ? 'h-8 px-3.5 text-xs' : 'h-9 px-4 text-sm'
            } ${
              shotMode === 'flick' && !isTopViewActive
                ? 'bg-[#f3efe2] text-[#101a1f]'
                : 'bg-transparent text-[#b9c4c8] hover:text-white'
            }`}
          >
            <span>Flick</span>
          </button>

          <button
            onClick={() => {
              onChangeShotMode('shove');
              if (isTopViewActive) onChangeCamera('side');
            }}
            className={`flex items-center gap-1.5 rounded-[1px] font-display font-extrabold tracking-wider uppercase transition-colors whitespace-nowrap ${
              compactLandscape ? 'h-8 px-3.5 text-xs' : 'h-9 px-4 text-sm'
            } ${
              shotMode === 'shove' && !isTopViewActive
                ? 'bg-[#f3efe2] text-[#101a1f]'
                : 'bg-transparent text-[#b9c4c8] hover:text-white'
            }`}
          >
            <span>Shove</span>
            <span className="hidden sm:inline text-[9px] font-mono-nums opacity-50">S</span>
          </button>

          <button
            onClick={() => onChangeCamera(isTopViewActive ? 'side' : 'top')}
            className={`flex items-center gap-1.5 rounded-[1px] font-display font-extrabold tracking-wider uppercase transition-colors whitespace-nowrap ${
              compactLandscape ? 'h-8 px-3.5 text-xs' : 'h-9 px-4 text-sm'
            } ${
              isTopViewActive
                ? 'bg-[#f3efe2] text-[#101a1f]'
                : 'bg-transparent text-[#b9c4c8] hover:text-white'
            }`}
          >
            <span>Top View</span>
            <span className="hidden sm:inline text-[9px] font-mono-nums opacity-50">V</span>
          </button>
        </div>

        {/* Bottom-Right Utility Icons */}
        <div className="pointer-events-auto absolute right-0 bottom-0.5 flex items-center gap-1">
          {chatOpen && (
            <div className="absolute bottom-full right-0 mb-2 flex flex-wrap justify-end gap-1 w-60 rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/95 p-2 shadow-2xl animate-panel-in">
              {QUICK_EMOTES.map((text) => (
                <button
                  key={text}
                  onClick={() => {
                    onSendEmote(text);
                    setChatOpen(false);
                  }}
                  className="rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d] hover:bg-[#e07a1f] px-2 py-1 text-[11px] font-semibold text-[#f3efe2] transition-colors"
                >
                  {text}
                </button>
              ))}
            </div>
          )}

          {gameMode === 'pass_and_play' && !isFourPlayer && (
            <button
              onClick={onToggleAutoFlip}
              title="Auto-flip view per turn"
              className={`flex h-8 w-8 items-center justify-center rounded-[2px] border ${
                autoFlipPassPlay
                  ? 'border-[#f3efe2] bg-[#f3efe2] text-[#101a1f]'
                  : 'border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#b9c4c8]'
              }`}
            >
              <FlipVertical2 className="h-3.5 w-3.5" />
            </button>
          )}

          <button
            onClick={() => setChatOpen((v) => !v)}
            aria-label="Quick banter"
            className={`flex h-8 w-8 items-center justify-center rounded-[2px] border ${
              chatOpen
                ? 'border-[#e07a1f] bg-[#e07a1f] text-white'
                : 'border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]'
            }`}
          >
            <MessageSquare className="h-3.5 w-3.5" />
          </button>

          <button
            onClick={onToggleMute}
            aria-label={isMuted ? 'Unmute sound' : 'Mute sound'}
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]"
          >
            {isMuted ? <VolumeX className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
          </button>

          <button
            onClick={onToggleFullscreen}
            aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
            className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]"
          >
            {isFullscreen ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* PAUSE MENU + SETTINGS */}
      {isPaused && !matchWinner && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#080e11]/75 p-4 animate-panel-in">
          <div
            className={`w-full max-w-xs rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/96 text-center text-[#f3efe2] shadow-2xl ${
              compactLandscape ? 'p-4' : 'p-6'
            }`}
          >
            <div className="h-[2px] w-12 mx-auto bg-[#e07a1f] mb-2" />
            <h2
              className={`font-display font-extrabold tracking-wider uppercase ${
                compactLandscape ? 'text-3xl mb-3' : 'text-4xl mb-4'
              }`}
            >
              {settingsOpen ? 'Settings' : 'Paused'}
            </h2>

            {settingsOpen ? (
              <div className="space-y-2.5 text-left">
                <button
                  onClick={onToggleMute}
                  className="flex h-10 w-full items-center justify-between rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d] px-3 text-xs font-bold uppercase text-white"
                >
                  <span>Sound Effects</span>
                  <span className="font-mono-nums text-[#fbbf24]">
                    {isMuted ? 'Muted' : 'On'}
                  </span>
                </button>

                <button
                  onClick={onToggleAmbient}
                  className="flex h-10 w-full items-center justify-between rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d] px-3 text-xs font-bold uppercase text-white"
                >
                  <span>Classroom Sound</span>
                  <span className="font-mono-nums text-[#fbbf24]">
                    {ambientEnabled ? 'On' : 'Off'}
                  </span>
                </button>

                <button
                  onClick={() => {
                    const order: CameraPreset[] = ['side', 'low', 'top'];
                    const next = order[(order.indexOf(cameraPreset) + 1) % order.length];
                    onChangeCamera(next);
                  }}
                  className="flex h-10 w-full items-center justify-between rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d] px-3 text-xs font-bold uppercase text-white"
                >
                  <span>Camera Angle</span>
                  <span className="font-mono-nums text-[#fbbf24] uppercase">
                    {cameraPreset}
                  </span>
                </button>

                {gameMode === 'pass_and_play' && !isFourPlayer && (
                  <button
                    onClick={onToggleAutoFlip}
                    className="flex h-10 w-full items-center justify-between rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d] px-3 text-xs font-bold uppercase text-white"
                  >
                    <span>Flip Camera Per Turn</span>
                    <span className="font-mono-nums text-[#fbbf24]">
                      {autoFlipPassPlay ? 'On' : 'Off'}
                    </span>
                  </button>
                )}

                <button
                  onClick={() => setSettingsOpen(false)}
                  className="h-10 w-full rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-lg font-extrabold tracking-widest text-white uppercase"
                >
                  Back
                </button>
              </div>
            ) : (
              <div className="space-y-2">
                <button
                  onClick={onTogglePause}
                  className="h-11 w-full flex items-center justify-center gap-2 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-xl font-extrabold tracking-widest text-white uppercase shadow"
                >
                  <Play className="h-4 w-4 fill-current" />
                  Resume
                </button>
                {gameMode !== 'online' && (
                  <button
                    onClick={onRestartMatch}
                    className="h-10 w-full flex items-center justify-center gap-2 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-lg font-extrabold tracking-wider text-white uppercase"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Restart
                  </button>
                )}
                <button
                  onClick={() => setSettingsOpen(true)}
                  className="h-10 w-full flex items-center justify-center gap-2 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-lg font-extrabold tracking-wider text-white uppercase"
                >
                  <Settings className="h-4 w-4" />
                  Settings
                </button>
                <button
                  onClick={onExitMatch}
                  className="h-10 w-full rounded-[2px] border border-[#e8dfc8]/15 bg-[#0b1317] hover:bg-[#18262d] font-display text-lg font-extrabold tracking-wider text-[#b9c4c8] uppercase"
                >
                  Exit Match
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* MATCH RESULTS MODAL */}
      {matchWinner && !isReplaying && (
        <div className="pointer-events-auto absolute inset-0 z-30 flex items-center justify-center bg-[#080e11]/75 p-4 animate-panel-in">
          <div
            className={`w-full max-w-md rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/96 text-center text-[#f3efe2] shadow-2xl ${
              compactLandscape ? 'p-4' : 'p-6'
            }`}
          >
            <div className="mx-auto mb-2 flex h-10 w-10 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#e07a1f] text-white">
              <Trophy className="h-5 w-5" />
            </div>
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-wide uppercase">
              {(winnerInfo?.name ?? 'Champion')} Wins
            </h2>

            {/* Standings Grid (works cleanly for 2P & 4P) */}
            <div
              className={`mt-3 grid gap-2 rounded-[2px] border border-[#e8dfc8]/15 bg-[#0b1317] p-2.5 ${
                players.length > 2 ? 'grid-cols-2' : 'grid-cols-2'
              }`}
            >
              {players.map((p) => (
                <div
                  key={p.slot}
                  className={`flex items-center justify-between gap-2 rounded-[2px] border px-2 py-1.5 ${
                    p.slot === matchWinner
                      ? 'border-[#e07a1f]/70 bg-[#18262d]'
                      : 'border-[#e8dfc8]/10 bg-[#101a1f]'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <img
                      src={getAvatarSpec(p.avatarId).imageUrl}
                      alt={p.name}
                      referrerPolicy="no-referrer"
                      className="h-7 w-7 rounded-[2px] object-cover border border-[#e8dfc8]/20 shrink-0"
                    />
                    <div className="text-left min-w-0">
                      <div className="font-display text-xs font-bold uppercase truncate">
                        {p.name}
                      </div>
                      <div className="text-[9px] text-[#b9c4c8] truncate">
                        {getPenSpec(p.penId).shortName}
                      </div>
                    </div>
                  </div>
                  <div className="font-mono-nums text-lg font-extrabold text-[#fbbf24]">
                    {p.score}
                  </div>
                </div>
              ))}
            </div>

            {/* Real Match Stats */}
            <div className="mt-2.5 grid grid-cols-3 gap-2 font-mono-nums text-xs text-[#b9c4c8]">
              <div className="rounded-[2px] border border-[#e8dfc8]/10 bg-[#18262d] py-1.5">
                <div className="text-[10px] uppercase text-[#94a3b8]">Rounds</div>
                <div className="font-bold text-white">{matchStats.rounds}</div>
              </div>
              <div className="rounded-[2px] border border-[#e8dfc8]/10 bg-[#18262d] py-1.5">
                <div className="text-[10px] uppercase text-[#94a3b8]">Flicks</div>
                <div className="font-bold text-white">{matchStats.flicks}</div>
              </div>
              <div className="rounded-[2px] border border-[#e8dfc8]/10 bg-[#18262d] py-1.5">
                <div className="text-[10px] uppercase text-[#94a3b8]">Pen Hits</div>
                <div className="font-bold text-white">{matchStats.hits}</div>
              </div>
            </div>

            {hasReplay && (
              <button
                onClick={onStartReplay}
                className="mt-2.5 flex h-9 w-full items-center justify-center gap-1.5 rounded-[2px] border border-[#e07a1f]/60 bg-[#18262d] hover:bg-[#21333c] font-display text-sm font-extrabold tracking-wider text-[#fbbf24] uppercase"
              >
                <Film className="h-4 w-4 text-[#e07a1f]" />
                Watch Winning KO Replay
              </button>
            )}

            <div className="mt-3 flex gap-2.5">
              <button
                onClick={onExitMatch}
                className="h-11 flex-1 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-base font-extrabold tracking-wider text-white uppercase"
              >
                Return to Lobby
              </button>
              <button
                onClick={onRematch}
                className="h-11 flex-1 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-lg font-extrabold tracking-widest text-white uppercase shadow"
              >
                Rematch
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
