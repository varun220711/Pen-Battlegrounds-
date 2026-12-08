import React, { useState } from 'react';
import {
  ArrowLeft,
  Bot,
  Check,
  Copy,
  Globe,
  Maximize2,
  Minimize2,
  RefreshCw,
  Share2,
  Smartphone,
  Sparkles,
  Users,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { AVATARS, BOT_PROFILES, getAvatarSpec, getPenSpec, PENS } from '../game/pens';
import {
  ALL_SLOTS,
  AppScreen,
  ArenaMode,
  BotDifficulty,
  GameMode,
  MatchFormat,
  PlayerSlot,
  PresenceOffer,
  RoomStatePayload,
  RulesMode,
} from '../game/types';

export interface LocalFighterConfig {
  slot: PlayerSlot;
  name: string;
  avatarId: string;
  penId: string;
  isBot: boolean;
}

const SLOT_ACCENT_BAR: Record<PlayerSlot, string> = {
  p1: 'bg-[#22c55e]',
  p2: 'bg-[#f59e0b]',
  p3: 'bg-[#38bdf8]',
  p4: 'bg-[#fb7185]',
};

const SLOT_LABEL_COLOR: Record<PlayerSlot, string> = {
  p1: 'text-[#22c55e]',
  p2: 'text-[#f59e0b]',
  p3: 'text-[#38bdf8]',
  p4: 'text-[#fb7185]',
};

interface LobbyOverlayProps {
  screen: AppScreen;
  setScreen: (s: AppScreen) => void;
  gameMode: GameMode;
  setGameMode: (m: GameMode) => void;
  matchFormat: MatchFormat;
  setMatchFormat: (f: MatchFormat) => void;
  rules: RulesMode;
  setRules: (r: RulesMode) => void;
  arena: ArenaMode;
  setArena: (a: ArenaMode) => void;
  bestOf: number;
  setBestOf: (b: number) => void;
  botDifficulty: BotDifficulty;
  setBotDifficulty: (d: BotDifficulty) => void;
  fighters: Record<PlayerSlot, LocalFighterConfig>;
  onUpdateFighter: (slot: PlayerSlot, patch: Partial<LocalFighterConfig>) => void;
  showcaseSlot: PlayerSlot;
  setShowcaseSlot: (slot: PlayerSlot) => void;
  isMuted: boolean;
  onToggleMute: () => void;
  ambientEnabled: boolean;
  onToggleAmbient: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  compactLandscape: boolean;
  onStartLocalMatch: () => void;
  onlineRoom: RoomStatePayload | null;
  mySlot: PlayerSlot;
  onlineError: string | null;
  joinCodeInput: string;
  setJoinCodeInput: (c: string) => void;
  onCreateOnlineRoom: () => void;
  onJoinOnlineRoom: (code: string) => void;
  onLeaveOnlineRoom: () => void;
  onUpdateOnlineSettings: (opts: {
    format?: MatchFormat;
    rules?: RulesMode;
    arena?: ArenaMode;
    bestOf?: number;
  }) => void;
  onStartOnlinePartyMatch: () => void;
  presenceOffer: PresenceOffer | null;
  onAcceptPresenceOffer: (offerId: string) => void;
  onDeclinePresenceOffer: (offerId: string) => void;
}

const PenThumbSvg: React.FC<{
  primary: string;
  secondary: string;
  accent: string;
  double?: boolean;
  small?: boolean;
}> = ({ primary, secondary, accent, double, small }) => (
  <svg
    viewBox="0 0 80 28"
    className={small ? 'h-3.5 w-8 shrink-0' : 'h-6 w-16 sm:h-7 sm:w-20'}
    aria-hidden="true"
  >
    <g transform={small ? '' : 'rotate(-10 40 14)'}>
      {double ? (
        <g>
          <rect x="10" y="5" width="50" height="7" rx="1.5" fill={primary} stroke="#cbd5e1" strokeWidth="1" />
          <rect x="10" y="16" width="50" height="7" rx="1.5" fill={primary} stroke="#cbd5e1" strokeWidth="1" />
          <rect x="20" y="3.5" width="7" height="21" rx="1" fill="#18181b" stroke="#cbd5e1" strokeWidth="0.9" />
          <rect x="46" y="3.5" width="7" height="21" rx="1" fill="#18181b" stroke="#cbd5e1" strokeWidth="0.9" />
          <polygon points="60,5 71,8.5 60,12" fill={accent} />
          <polygon points="60,16 71,19.5 60,23" fill={accent} />
        </g>
      ) : (
        <g>
          <rect x="8" y="9" width="16" height="10" rx="1.5" fill={secondary} stroke="#0f172a" strokeWidth="1" />
          <rect x="22" y="10" width="38" height="8" rx="1" fill={primary} stroke="#0f172a" strokeWidth="1" />
          <rect x="12" y="7" width="14" height="2" rx="0.8" fill={accent} />
          <polygon points="60,10 73,14 60,18" fill={accent} stroke="#0f172a" strokeWidth="0.9" />
        </g>
      )}
    </g>
  </svg>
);

export const LobbyOverlay: React.FC<LobbyOverlayProps> = ({
  screen,
  setScreen,
  gameMode,
  setGameMode,
  matchFormat,
  setMatchFormat,
  rules,
  setRules,
  arena,
  setArena,
  bestOf,
  setBestOf,
  botDifficulty,
  setBotDifficulty,
  fighters,
  onUpdateFighter,
  showcaseSlot,
  setShowcaseSlot,
  isMuted,
  onToggleMute,
  ambientEnabled,
  onToggleAmbient,
  isFullscreen,
  onToggleFullscreen,
  compactLandscape,
  onStartLocalMatch,
  onlineRoom,
  mySlot,
  onlineError,
  joinCodeInput,
  setJoinCodeInput,
  onCreateOnlineRoom,
  onJoinOnlineRoom,
  onLeaveOnlineRoom,
  onUpdateOnlineSettings,
  onStartOnlinePartyMatch,
  presenceOffer,
  onAcceptPresenceOffer,
  onDeclinePresenceOffer,
}) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const activeBot =
    BOT_PROFILES.find((b) => b.difficulty === botDifficulty) ?? BOT_PROFILES[1];

  const activeShowcasePenId = fighters[showcaseSlot]?.penId ?? 'butterflow';
  const showcasePen = getPenSpec(activeShowcasePenId);

  const cycleAvatar = (slot: PlayerSlot) => {
    const currentId = fighters[slot].avatarId;
    const idx = AVATARS.findIndex((a) => a.id === currentId);
    const next = AVATARS[(idx + 1) % AVATARS.length];
    onUpdateFighter(slot, { avatarId: next.id });
  };

  const handleCopyCode = () => {
    if (!onlineRoom) return;
    navigator.clipboard?.writeText(onlineRoom.roomCode).catch(() => {});
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 1800);
  };

  const handleShareLink = () => {
    if (!onlineRoom) return;
    const url = `${window.location.origin}${window.location.pathname}?room=${onlineRoom.roomCode}`;
    if (navigator.share) {
      navigator
        .share({
          title: 'Pen Battlegrounds — Join Desk!',
          text: `Join my Pen Battlegrounds party (${onlineRoom.roomCode})`,
          url,
        })
        .catch(() => {});
    } else {
      navigator.clipboard?.writeText(url).catch(() => {});
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1800);
    }
  };

  const renderPresenceInviteCard = () => {
    if (!presenceOffer) return null;
    const peerAvatar = getAvatarSpec(presenceOffer.peerAvatarId);
    const peerPen = getPenSpec(presenceOffer.peerPenId);
    return (
      <div className="pointer-events-auto fixed bottom-4 right-4 z-40 w-[300px] sm:w-[330px] rounded-[2px] border border-[#e07a1f]/75 bg-[#101a1f]/95 p-3 text-[#f3efe2] shadow-2xl animate-panel-in">
        <div className="flex items-center gap-2.5">
          <img
            src={peerAvatar.imageUrl}
            alt={presenceOffer.peerName}
            referrerPolicy="no-referrer"
            className="h-10 w-10 rounded-[2px] object-cover border border-[#e8dfc8]/25 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="font-display text-[10px] font-extrabold uppercase tracking-widest text-[#f59e0b]">
              {presenceOffer.waitingForYou ? 'Party Invite · Waiting' : 'Player Online'}
            </div>
            <div className="text-xs font-semibold text-[#f3efe2] leading-snug truncate">
              Play with <span className="font-bold text-white">{presenceOffer.peerName}</span>?
            </div>
            <div className="text-[10px] text-[#b9c4c8] truncate">
              Pen: {peerPen.shortName} · Joins shared party
            </div>
          </div>
        </div>
        <div className="mt-2.5 grid grid-cols-2 gap-2">
          <button
            onClick={() => onAcceptPresenceOffer(presenceOffer.offerId)}
            className="h-8 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-sm font-extrabold tracking-wider text-white uppercase active:scale-[0.98]"
          >
            Yes
          </button>
          <button
            onClick={() => onDeclinePresenceOffer(presenceOffer.offerId)}
            className="h-8 rounded-[2px] border border-[#e8dfc8]/25 bg-[#18262d] hover:bg-[#21333c] font-display text-sm font-extrabold tracking-wider text-[#f3efe2] uppercase"
          >
            No
          </button>
        </div>
      </div>
    );
  };

  const renderUtilityButtons = () => (
    <div className="flex items-center gap-1.5">
      <button
        onClick={onToggleAmbient}
        title={ambientEnabled ? 'Classroom ambience: On' : 'Classroom ambience: Off'}
        aria-label="Toggle classroom ambience"
        className={`flex h-9 w-9 items-center justify-center rounded-[2px] border transition-colors ${
          ambientEnabled
            ? 'border-[#e07a1f]/70 bg-[#18262d] text-[#fbbf24]'
            : 'border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#94a3b8] hover:text-white'
        }`}
      >
        <Sparkles className="h-3.5 w-3.5" />
      </button>
      <button
        onClick={onToggleFullscreen}
        aria-label={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}
        className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]"
      >
        {isFullscreen ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
      </button>
      <button
        onClick={onToggleMute}
        aria-label={isMuted ? 'Unmute sound' : 'Mute sound'}
        className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]"
      >
        {isMuted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
      </button>
    </div>
  );

  // PEN SELECTION SCREEN
  if (screen === 'pens') {
    const editableSlots: PlayerSlot[] =
      gameMode === 'pass_and_play'
        ? matchFormat === '1v1v1v1'
          ? ALL_SLOTS
          : ['p1', 'p2']
        : ['p1'];

    return (
      <div
        className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between animate-panel-in ${
          compactLandscape ? 'p-3' : 'p-5 sm:p-6'
        }`}
      >
        {renderPresenceInviteCard()}

        <div className="pointer-events-auto flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setScreen(gameMode === 'online' && onlineRoom ? 'online' : 'lobby')}
              aria-label="Back"
              className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-[#e8dfc8]/25 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d] active:scale-95 transition-transform"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <div className="flex items-center gap-3">
                <h2
                  className={`font-display font-extrabold tracking-wide text-[#f3efe2] uppercase leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                    compactLandscape ? 'text-2xl' : 'text-3xl sm:text-4xl'
                  }`}
                >
                  Your Pen
                </h2>
                {editableSlots.length > 1 && (
                  <div className="flex items-center border border-[#e8dfc8]/20 bg-[#101a1f]/90 p-0.5 rounded-[2px]">
                    {editableSlots.map((slot) => (
                      <button
                        key={slot}
                        onClick={() => setShowcaseSlot(slot)}
                        className={`px-2.5 py-0.5 font-display text-xs font-extrabold uppercase tracking-wider ${
                          showcaseSlot === slot
                            ? 'bg-[#e07a1f] text-white'
                            : 'text-[#b9c4c8] hover:text-white'
                        }`}
                      >
                        {slot.toUpperCase()}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <p className="mt-0.5 text-[11px] font-medium text-[#e8dfc8]/85 drop-shadow">
                {rules === 'extreme' ? 'Extreme Rules' : 'Straight Fight'} · Drag pen to inspect
              </p>
            </div>
          </div>

          {renderUtilityButtons()}
        </div>

        <div
          className={`pointer-events-auto mx-auto w-full max-w-2xl bg-gradient-to-t from-[#0b1317]/90 via-[#101a1f]/55 to-transparent ${
            compactLandscape ? 'px-3 pt-2 pb-1' : 'px-4 pt-4 pb-2'
          }`}
        >
          <div className="text-center mb-2">
            <h3
              className={`font-display font-extrabold tracking-wide text-[#f3efe2] uppercase leading-none drop-shadow ${
                compactLandscape ? 'text-xl' : 'text-2xl sm:text-3xl'
              }`}
            >
              {showcasePen.name}
            </h3>
            <p className="mt-1 font-mono-nums text-[11px] sm:text-xs font-medium text-[#e8dfc8]/90">
              {showcasePen.massGrams.toFixed(1)} g · {showcasePen.lengthCm.toFixed(1)} cm · grip μ{' '}
              {showcasePen.grip.toFixed(2)}
            </p>
          </div>

          <div className="grid grid-cols-6 gap-1.5 sm:gap-2 mb-2.5">
            {PENS.map((pen) => {
              const selected = pen.id === activeShowcasePenId;
              return (
                <button
                  key={pen.id}
                  type="button"
                  onClick={() => onUpdateFighter(showcaseSlot, { penId: pen.id })}
                  className={`flex flex-col items-center justify-between rounded-[2px] bg-[#101a1f]/90 transition-all active:scale-95 ${
                    compactLandscape ? 'py-1.5 px-1' : 'py-2 px-1.5'
                  } ${
                    selected
                      ? 'border-2 border-[#f3efe2] shadow-[0_4px_12px_rgba(0,0,0,0.65)]'
                      : 'border border-[#e8dfc8]/20 hover:border-[#e8dfc8]/45'
                  }`}
                >
                  <PenThumbSvg
                    primary={pen.primaryColor}
                    secondary={pen.secondaryColor}
                    accent={pen.accentColor}
                    double={pen.isDoubleBarrel}
                  />
                  <span className="mt-1 text-[10px] sm:text-[11px] font-semibold text-[#f3efe2] truncate max-w-full">
                    {pen.shortName}
                  </span>
                </button>
              );
            })}
          </div>

          <button
            onClick={() => setScreen(gameMode === 'online' ? 'online' : 'lobby')}
            className={`mx-auto flex w-full max-w-md items-center justify-center rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display font-extrabold tracking-widest text-white uppercase shadow-lg active:scale-[0.99] transition-all ${
              compactLandscape ? 'h-10 text-xl' : 'h-12 text-2xl'
            }`}
          >
            Lock In
          </button>
        </div>
      </div>
    );
  }

  // PLAY ONLINE PARTY SCREEN
  if (screen === 'online') {
    const activeRoomFormat = onlineRoom?.format ?? matchFormat;
    const partySlots = activeRoomFormat === '1v1v1v1' ? ALL_SLOTS : (['p1', 'p2'] as PlayerSlot[]);
    const isHost = onlineRoom ? onlineRoom.hostSlot === mySlot : true;
    const humanCount = onlineRoom
      ? partySlots.filter((s) => onlineRoom.players[s] && !onlineRoom.players[s]?.isBot).length
      : 0;

    return (
      <div
        className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between animate-panel-in ${
          compactLandscape ? 'p-3' : 'p-5 sm:p-6'
        }`}
      >
        {renderPresenceInviteCard()}

        <div className="pointer-events-auto flex items-start justify-between gap-2">
          <div className="flex items-center gap-3">
            <button
              onClick={() => {
                if (onlineRoom) onLeaveOnlineRoom();
                setScreen('lobby');
              }}
              aria-label="Back to lobby"
              className="flex h-10 w-10 items-center justify-center rounded-[2px] border border-[#e8dfc8]/25 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]"
            >
              <ArrowLeft className="h-4 w-4" />
            </button>
            <div>
              <h2
                className={`font-display font-extrabold tracking-wide text-[#f3efe2] uppercase leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                  compactLandscape ? 'text-2xl' : 'text-3xl sm:text-4xl'
                }`}
              >
                {onlineRoom ? 'Party Room' : 'Play Online'}
              </h2>
              <p className="mt-0.5 text-[11px] font-medium text-[#e8dfc8]/85 drop-shadow">
                {onlineRoom
                  ? 'Invite friends or start immediately with bots filling empty seats'
                  : 'Create a 1v1 or 1v1v1v1 party room or join with code'}
              </p>
            </div>
          </div>

          {renderUtilityButtons()}
        </div>

        <div
          className={`pointer-events-auto my-auto mx-0 w-full rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/94 text-[#f3efe2] shadow-2xl ${
            compactLandscape ? 'max-w-xl p-3.5' : 'max-w-lg p-5'
          }`}
        >
          {!onlineRoom ? (
            <div className={compactLandscape ? 'grid grid-cols-2 gap-3.5 items-end' : 'space-y-3.5'}>
              <div className="space-y-2.5">
                <div>
                  <label className="block font-display text-xs font-bold tracking-wider text-[#b9c4c8] uppercase mb-1">
                    Your Name
                  </label>
                  <input
                    type="text"
                    maxLength={18}
                    value={fighters.p1.name}
                    onChange={(e) => onUpdateFighter('p1', { name: e.target.value })}
                    placeholder="Enter your name"
                    className="w-full h-10 rounded-[2px] border border-[#e8dfc8]/20 bg-[#0b1317] px-3 text-sm font-semibold text-white outline-none focus:border-[#e07a1f]"
                  />
                </div>

                {/* Format Switch: 1v1 vs 1v1v1v1 */}
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    onClick={() => setMatchFormat('1v1')}
                    className={`h-8 rounded-[2px] border font-display text-xs font-extrabold uppercase tracking-wider ${
                      matchFormat === '1v1'
                        ? 'border-[#f3efe2] bg-[#f3efe2] text-[#101a1f]'
                        : 'border-[#e8dfc8]/20 bg-[#18262d] text-[#b9c4c8]'
                    }`}
                  >
                    1v1 Duel
                  </button>
                  <button
                    onClick={() => setMatchFormat('1v1v1v1')}
                    className={`h-8 rounded-[2px] border font-display text-xs font-extrabold uppercase tracking-wider ${
                      matchFormat === '1v1v1v1'
                        ? 'border-[#f3efe2] bg-[#f3efe2] text-[#101a1f]'
                        : 'border-[#e8dfc8]/20 bg-[#18262d] text-[#b9c4c8]'
                    }`}
                  >
                    1v1v1v1 FFA
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-1.5">
                  <button
                    onClick={() => {
                      setShowcaseSlot('p1');
                      setScreen('pens');
                    }}
                    className="h-9 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] px-2 text-xs font-bold text-[#f3efe2] truncate"
                  >
                    {getPenSpec(fighters.p1.penId).shortName}
                  </button>
                  <button
                    onClick={() => setRules(rules === 'classic' ? 'extreme' : 'classic')}
                    className={`h-9 rounded-[2px] border px-2 font-display text-xs font-extrabold uppercase tracking-wider ${
                      rules === 'extreme'
                        ? 'border-[#e07a1f] bg-[#e07a1f]/25 text-white'
                        : 'border-[#e8dfc8]/20 bg-[#18262d] text-[#f3efe2]'
                    }`}
                  >
                    {rules === 'extreme' ? 'Extreme' : 'Classic'}
                  </button>
                  <button
                    onClick={() => setBestOf(bestOf === 3 ? 5 : 3)}
                    className="h-9 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] px-2 font-mono-nums text-xs font-bold text-[#f3efe2]"
                  >
                    BO{bestOf}
                  </button>
                </div>

                <button
                  onClick={onCreateOnlineRoom}
                  className="w-full h-11 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-xl font-extrabold tracking-widest text-white uppercase shadow"
                >
                  Create Party
                </button>
              </div>

              <div className={compactLandscape ? 'space-y-2.5 border-l border-[#e8dfc8]/15 pl-3.5' : 'space-y-2.5 pt-2 border-t border-[#e8dfc8]/15'}>
                <label className="block font-display text-xs font-bold tracking-wider text-[#b9c4c8] uppercase">
                  Join Party Code
                </label>
                <input
                  type="text"
                  maxLength={6}
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="E5A5H"
                  className="w-full h-10 rounded-[2px] border border-[#e8dfc8]/20 bg-[#0b1317] px-3 font-mono-nums text-base font-bold tracking-[0.2em] text-white uppercase outline-none focus:border-[#e07a1f]"
                />
                <button
                  onClick={() => onJoinOnlineRoom(joinCodeInput)}
                  disabled={joinCodeInput.trim().length < 4}
                  className="w-full h-11 rounded-[2px] border border-[#e8dfc8]/25 bg-[#f3efe2] hover:bg-white disabled:opacity-35 font-display text-xl font-extrabold tracking-wider text-[#101a1f] uppercase"
                >
                  Join
                </button>
                {onlineError && (
                  <p className="rounded-[2px] border border-red-500/50 bg-red-950/75 px-2.5 py-1.5 text-xs font-semibold text-red-200">
                    {onlineError}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Top Code + Format Bar */}
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-[2px] border border-[#e8dfc8]/15 bg-[#0b1317] px-3 py-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-widest text-[#b9c4c8]">
                    Party Code:{' '}
                  </span>
                  <span className="font-mono-nums text-lg font-extrabold tracking-[0.2em] text-white">
                    {onlineRoom.roomCode}
                  </span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    onClick={handleCopyCode}
                    className="flex h-7 items-center gap-1 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] px-2 text-[11px] font-bold text-[#f3efe2]"
                  >
                    {copiedCode ? <Check className="h-3 w-3 text-[#22c55e]" /> : <Copy className="h-3 w-3" />}
                    {copiedCode ? 'Copied' : 'Code'}
                  </button>
                  <button
                    onClick={handleShareLink}
                    className="flex h-7 items-center gap-1 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] px-2 text-[11px] font-bold text-[#f3efe2]"
                  >
                    {copiedLink ? <Check className="h-3 w-3 text-[#22c55e]" /> : <Share2 className="h-3 w-3" />}
                    {copiedLink ? 'Copied' : 'Invite'}
                  </button>
                </div>
              </div>

              {/* Roster Grid */}
              <div className={`grid gap-2 ${partySlots.length > 2 ? 'grid-cols-2' : 'grid-cols-2'}`}>
                {partySlots.map((slot) => {
                  const player = onlineRoom.players[slot];
                  return (
                    <div
                      key={slot}
                      className="rounded-[2px] border border-[#e8dfc8]/15 bg-[#18262d]/85 overflow-hidden"
                    >
                      <div className="flex items-center gap-2 p-2">
                        {player ? (
                          <>
                            <img
                              src={getAvatarSpec(player.avatarId).imageUrl}
                              alt={player.name}
                              referrerPolicy="no-referrer"
                              className="h-8 w-8 rounded-[2px] object-cover border border-[#e8dfc8]/20 shrink-0"
                            />
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5">
                                <span className={`font-display text-xs font-extrabold uppercase truncate ${SLOT_LABEL_COLOR[slot]}`}>
                                  {player.name}
                                </span>
                                {slot === mySlot && (
                                  <span className="text-[9px] font-bold uppercase text-[#f3efe2]/70">(You)</span>
                                )}
                              </div>
                              <div className="text-[10px] text-[#b9c4c8] truncate">
                                {getPenSpec(player.penId).shortName}
                              </div>
                            </div>
                          </>
                        ) : (
                          <>
                            <div className="flex h-8 w-8 items-center justify-center rounded-[2px] border border-dashed border-[#e8dfc8]/25 bg-[#101a1f] text-[#94a3b8] shrink-0">
                              <Bot className="h-4 w-4" />
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="font-display text-xs font-bold uppercase text-[#b9c4c8]">
                                {slot.toUpperCase()} · Bot Fill
                              </div>
                              <div className="text-[10px] text-[#94a3b8] truncate">
                                Bot joins on Start
                              </div>
                            </div>
                          </>
                        )}
                      </div>
                      <div className={`h-[2px] w-full ${SLOT_ACCENT_BAR[slot]}`} />
                    </div>
                  );
                })}
              </div>

              {/* Host Settings Row */}
              {isHost && (
                <div className="grid grid-cols-4 gap-1.5">
                  <button
                    onClick={() =>
                      onUpdateOnlineSettings({
                        format: activeRoomFormat === '1v1' ? '1v1v1v1' : '1v1',
                      })
                    }
                    className="h-8 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-xs font-extrabold uppercase text-[#fbbf24]"
                  >
                    {activeRoomFormat}
                  </button>
                  <button
                    onClick={() =>
                      onUpdateOnlineSettings({
                        rules: onlineRoom.rules === 'classic' ? 'extreme' : 'classic',
                      })
                    }
                    className="h-8 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-xs font-extrabold uppercase text-[#f3efe2]"
                  >
                    {onlineRoom.rules}
                  </button>
                  <button
                    onClick={() =>
                      onUpdateOnlineSettings({
                        arena: onlineRoom.arena === 'open_desk' ? 'school_wall' : 'open_desk',
                      })
                    }
                    className="h-8 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-[11px] font-extrabold uppercase text-[#f3efe2] truncate px-1"
                  >
                    {onlineRoom.arena === 'school_wall' ? 'Wall' : 'Desk'}
                  </button>
                  <button
                    onClick={() =>
                      onUpdateOnlineSettings({
                        bestOf: onlineRoom.bestOf === 3 ? 5 : 3,
                      })
                    }
                    className="h-8 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-mono-nums text-xs font-bold text-[#f3efe2]"
                  >
                    BO{onlineRoom.bestOf}
                  </button>
                </div>
              )}

              {/* Actions */}
              <div className="flex gap-2">
                {isHost ? (
                  <button
                    onClick={onStartOnlinePartyMatch}
                    className="h-11 flex-1 rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display text-lg font-extrabold tracking-widest text-white uppercase shadow"
                  >
                    {humanCount < partySlots.length ? 'Start (Bots Fill Empty)' : 'Start Match'}
                  </button>
                ) : (
                  <div className="flex h-11 flex-1 items-center justify-center rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] font-display text-sm font-bold tracking-wider uppercase text-[#fbbf24]">
                    Waiting for host to start...
                  </div>
                )}
                <button
                  onClick={onLeaveOnlineRoom}
                  className="h-11 px-4 rounded-[2px] border border-[#e8dfc8]/20 bg-[#18262d] hover:bg-[#21333c] font-display text-sm font-bold uppercase tracking-wider text-[#b9c4c8]"
                >
                  Leave
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="h-1" />
      </div>
    );
  }

  // PLAYER VERSUS / PRE-MATCH LOBBY SCREEN
  const modeSubLabel =
    gameMode === 'bot'
      ? `Computer · ${botDifficulty === 'medium' ? 'Normal' : botDifficulty} · ${matchFormat}`
      : gameMode === 'pass_and_play'
      ? `Same Device · Pass & Play · ${matchFormat}`
      : `Online Party · ${matchFormat}`;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex flex-col justify-between animate-panel-in ${
        compactLandscape ? 'p-3' : 'p-5 sm:p-6'
      }`}
    >
      {renderPresenceInviteCard()}

      {/* Top Row: Left [RULES] | Right [Mode Switch + Format + BO3 + Audio/FS] */}
      <div className="pointer-events-auto flex items-start justify-between gap-2">
        <button
          onClick={() => setRules(rules === 'classic' ? 'extreme' : 'classic')}
          className="flex items-center gap-2.5 text-left group"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-[2px] border border-[#e8dfc8]/25 bg-[#101a1f]/90 text-[#f3efe2] group-hover:bg-[#18262d]">
            <RefreshCw className="h-4 w-4" />
          </span>
          <div>
            <div
              className={`font-display font-extrabold tracking-wide uppercase leading-none drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)] ${
                compactLandscape ? 'text-2xl' : 'text-3xl'
              } text-[#f3efe2]`}
            >
              {rules === 'extreme' ? 'Extreme Rules' : 'Classic Rules'}
            </div>
            <div className="text-[11px] font-medium text-[#e8dfc8]/85 capitalize drop-shadow">
              {modeSubLabel}
            </div>
          </div>
        </button>

        {/* Right Rectangular Utility Controls */}
        <div className="flex items-center gap-1.5 flex-wrap justify-end">
          <div className="flex items-center border border-[#e8dfc8]/20 bg-[#101a1f]/90 p-0.5 rounded-[2px]">
            <button
              onClick={() => setGameMode('bot')}
              className={`flex items-center gap-1 px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap ${
                gameMode === 'bot'
                  ? 'bg-[#f3efe2] text-[#101a1f]'
                  : 'text-[#b9c4c8] hover:text-white'
              }`}
            >
              <Bot className="h-3.5 w-3.5" />
              Bot
            </button>
            <button
              onClick={() => setGameMode('pass_and_play')}
              className={`flex items-center gap-1 px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap ${
                gameMode === 'pass_and_play'
                  ? 'bg-[#f3efe2] text-[#101a1f]'
                  : 'text-[#b9c4c8] hover:text-white'
              }`}
            >
              <Smartphone className="h-3.5 w-3.5" />
              Pass & Play
            </button>
            <button
              onClick={() => {
                setGameMode('online');
                setScreen('online');
              }}
              className={`flex items-center gap-1 px-2.5 py-1 font-display text-xs font-extrabold uppercase tracking-wider whitespace-nowrap ${
                gameMode === 'online'
                  ? 'bg-[#f3efe2] text-[#101a1f]'
                  : 'text-[#b9c4c8] hover:text-white'
              }`}
            >
              <Globe className="h-3.5 w-3.5" />
              Online
            </button>
          </div>

          <button
            onClick={() => setMatchFormat(matchFormat === '1v1' ? '1v1v1v1' : '1v1')}
            className={`flex h-9 items-center gap-1 px-2.5 rounded-[2px] border font-display text-xs font-extrabold uppercase tracking-wider ${
              matchFormat === '1v1v1v1'
                ? 'border-[#e07a1f] bg-[#e07a1f] text-white'
                : 'border-[#e8dfc8]/20 bg-[#101a1f]/90 text-[#f3efe2] hover:bg-[#18262d]'
            }`}
          >
            <Users className="h-3.5 w-3.5" />
            {matchFormat}
          </button>

          <button
            onClick={() => setBestOf(bestOf === 3 ? 5 : 3)}
            className="h-9 px-2.5 rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 font-mono-nums text-xs font-bold text-[#f3efe2] hover:bg-[#18262d]"
          >
            BO{bestOf}
          </button>

          {renderUtilityButtons()}
        </div>
      </div>

      {/* Left-Aligned Unboxed Player Stack (1v1 or 1v1v1v1) */}
      <div
        className={`pointer-events-auto my-auto mx-0 w-full ${
          compactLandscape
            ? matchFormat === '1v1v1v1'
              ? 'max-w-[360px]'
              : 'max-w-[310px]'
            : matchFormat === '1v1v1v1'
            ? 'max-w-[390px]'
            : 'max-w-[360px]'
        }`}
      >
        {matchFormat === '1v1' ? (
          <div className="relative grid grid-cols-2 gap-3.5 items-start">
            <span className="pointer-events-none absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 z-10 font-display text-lg sm:text-xl font-extrabold italic text-[#e07a1f] drop-shadow-[0_2px_6px_rgba(0,0,0,0.9)]">
              VS
            </span>

            {/* Left Player Column */}
            <div>
              <div
                className={`relative w-full overflow-hidden border-2 border-[#101a1f] bg-[#18262d] shadow-xl ${
                  compactLandscape ? 'h-24' : 'h-36 sm:h-40'
                }`}
              >
                <img
                  src={getAvatarSpec(fighters.p1.avatarId).imageUrl}
                  alt={fighters.p1.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <button
                  onClick={() => cycleAvatar('p1')}
                  title="Switch avatar"
                  className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center bg-[#101a1f]/85 text-[#f3efe2] hover:bg-[#101a1f]"
                >
                  <RefreshCw className="h-3 w-3" />
                </button>
              </div>

              <div className="mt-1.5">
                <input
                  type="text"
                  maxLength={14}
                  value={fighters.p1.name}
                  onChange={(e) => onUpdateFighter('p1', { name: e.target.value })}
                  aria-label="Player 1 name"
                  className="w-full bg-transparent font-display text-base sm:text-lg font-extrabold tracking-wide text-white uppercase outline-none focus:bg-black/40 px-0.5 leading-tight drop-shadow"
                />
                <div className="h-[2px] w-full bg-[#22c55e] my-1" />
                <button
                  onClick={() => {
                    setShowcaseSlot('p1');
                    setScreen('pens');
                  }}
                  className="flex items-center gap-1.5 text-left hover:opacity-85 w-full"
                >
                  <PenThumbSvg
                    primary={getPenSpec(fighters.p1.penId).primaryColor}
                    secondary={getPenSpec(fighters.p1.penId).secondaryColor}
                    accent={getPenSpec(fighters.p1.penId).accentColor}
                    double={getPenSpec(fighters.p1.penId).isDoubleBarrel}
                    small
                  />
                  <span className="text-[11px] font-semibold text-[#f3efe2] truncate drop-shadow">
                    {getPenSpec(fighters.p1.penId).shortName}
                  </span>
                </button>
              </div>
            </div>

            {/* Right Opponent / P2 Column */}
            <div>
              <div
                className={`relative w-full overflow-hidden border-2 border-[#101a1f] bg-[#18262d] shadow-xl ${
                  compactLandscape ? 'h-24' : 'h-36 sm:h-40'
                }`}
              >
                <img
                  src={
                    gameMode === 'bot'
                      ? getAvatarSpec(activeBot.avatarId).imageUrl
                      : getAvatarSpec(fighters.p2.avatarId).imageUrl
                  }
                  alt={gameMode === 'bot' ? activeBot.name : fighters.p2.name}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                {gameMode === 'pass_and_play' && (
                  <button
                    onClick={() => cycleAvatar('p2')}
                    title="Switch P2 avatar"
                    className="absolute bottom-1 right-1 flex h-6 w-6 items-center justify-center bg-[#101a1f]/85 text-[#f3efe2] hover:bg-[#101a1f]"
                  >
                    <RefreshCw className="h-3 w-3" />
                  </button>
                )}
              </div>

              <div className="mt-1.5">
                {gameMode === 'bot' ? (
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-display text-base sm:text-lg font-extrabold tracking-wide text-white uppercase leading-tight truncate drop-shadow">
                      {activeBot.name}
                    </span>
                    <div className="flex items-center gap-0.5 shrink-0">
                      {(['easy', 'medium', 'hard'] as BotDifficulty[]).map((diff) => (
                        <button
                          key={diff}
                          onClick={() => setBotDifficulty(diff)}
                          className={`px-1.5 py-0.5 font-display text-[10px] font-bold uppercase ${
                            botDifficulty === diff
                              ? 'bg-[#e07a1f] text-white'
                              : 'bg-[#101a1f]/80 text-[#b9c4c8] hover:text-white'
                          }`}
                        >
                          {diff === 'medium' ? 'Med' : diff}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : (
                  <input
                    type="text"
                    maxLength={14}
                    value={fighters.p2.name}
                    onChange={(e) => onUpdateFighter('p2', { name: e.target.value })}
                    aria-label="Player 2 name"
                    className="w-full bg-transparent font-display text-base sm:text-lg font-extrabold tracking-wide text-white uppercase outline-none focus:bg-black/40 px-0.5 leading-tight drop-shadow"
                  />
                )}

                <div className="h-[2px] w-full bg-[#f59e0b] my-1" />

                {gameMode === 'pass_and_play' ? (
                  <button
                    onClick={() => {
                      setShowcaseSlot('p2');
                      setScreen('pens');
                    }}
                    className="flex items-center gap-1.5 text-left hover:opacity-85 w-full"
                  >
                    <PenThumbSvg
                      primary={getPenSpec(fighters.p2.penId).primaryColor}
                      secondary={getPenSpec(fighters.p2.penId).secondaryColor}
                      accent={getPenSpec(fighters.p2.penId).accentColor}
                      double={getPenSpec(fighters.p2.penId).isDoubleBarrel}
                      small
                    />
                    <span className="text-[11px] font-semibold text-[#f3efe2] truncate drop-shadow">
                      {getPenSpec(fighters.p2.penId).shortName}
                    </span>
                  </button>
                ) : (
                  <div className="flex items-center gap-1.5">
                    <PenThumbSvg
                      primary={getPenSpec(activeBot.preferredPenId).primaryColor}
                      secondary={getPenSpec(activeBot.preferredPenId).secondaryColor}
                      accent={getPenSpec(activeBot.preferredPenId).accentColor}
                      double={getPenSpec(activeBot.preferredPenId).isDoubleBarrel}
                      small
                    />
                    <span className="text-[11px] font-semibold text-[#f3efe2] truncate drop-shadow">
                      {getPenSpec(activeBot.preferredPenId).shortName}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          /* 1v1v1v1 4-Fighter Grid */
          <div className="grid grid-cols-2 gap-2">
            {ALL_SLOTS.map((slot) => {
              const f = fighters[slot];
              const isHuman = slot === 'p1' || gameMode === 'pass_and_play';
              const botProf =
                slot === 'p2'
                  ? BOT_PROFILES[0]
                  : slot === 'p3'
                  ? BOT_PROFILES[1]
                  : BOT_PROFILES[2];
              const displayName = isHuman ? f.name : `${botProf.name} (Bot)`;
              const displayAvatar = isHuman ? f.avatarId : botProf.avatarId;
              const displayPen = isHuman ? f.penId : botProf.preferredPenId;

              return (
                <div
                  key={slot}
                  className="rounded-[2px] border border-[#e8dfc8]/20 bg-[#101a1f]/90 overflow-hidden shadow-lg"
                >
                  <div className="flex items-center gap-2 p-2">
                    <div className="relative shrink-0">
                      <img
                        src={getAvatarSpec(displayAvatar).imageUrl}
                        alt={displayName}
                        referrerPolicy="no-referrer"
                        className="h-10 w-10 rounded-[2px] object-cover border border-[#e8dfc8]/20"
                      />
                      {isHuman && (
                        <button
                          onClick={() => cycleAvatar(slot)}
                          title="Switch avatar"
                          className="absolute -bottom-1 -right-1 flex h-4 w-4 items-center justify-center bg-[#101a1f] text-[#f3efe2] border border-[#e8dfc8]/20"
                        >
                          <RefreshCw className="h-2.5 w-2.5" />
                        </button>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      {isHuman ? (
                        <input
                          type="text"
                          maxLength={12}
                          value={f.name}
                          onChange={(e) => onUpdateFighter(slot, { name: e.target.value })}
                          className="w-full bg-transparent font-display text-sm font-extrabold uppercase text-white outline-none focus:bg-black/40 leading-tight"
                        />
                      ) : (
                        <div className="font-display text-sm font-extrabold uppercase text-white truncate leading-tight">
                          {displayName}
                        </div>
                      )}

                      {isHuman ? (
                        <button
                          onClick={() => {
                            setShowcaseSlot(slot);
                            setScreen('pens');
                          }}
                          className="mt-0.5 flex items-center gap-1 text-left hover:opacity-85 w-full"
                        >
                          <span className="text-[10px] font-semibold text-[#fbbf24] truncate">
                            {getPenSpec(displayPen).shortName}
                          </span>
                        </button>
                      ) : (
                        <div className="mt-0.5 text-[10px] font-medium text-[#b9c4c8] truncate">
                          {getPenSpec(displayPen).shortName}
                        </div>
                      )}
                    </div>
                  </div>
                  <div className={`h-[2px] w-full ${SLOT_ACCENT_BAR[slot]}`} />
                </div>
              );
            })}
          </div>
        )}

        {/* Desk & Pen Selection Strip */}
        <div
          className={`grid grid-cols-2 gap-1.5 ${
            compactLandscape ? 'mt-2 mb-2' : 'mt-3 mb-2.5'
          }`}
        >
          <button
            onClick={() => setArena(arena === 'open_desk' ? 'school_wall' : 'open_desk')}
            className="flex h-9 items-center justify-between border border-[#e8dfc8]/20 bg-[#101a1f]/90 hover:bg-[#18262d] px-2.5 rounded-[2px]"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#b9c4c8]">
              Desk
            </span>
            <span className="font-display text-xs font-extrabold tracking-wider text-[#f3efe2] uppercase truncate ml-2">
              {arena === 'school_wall' ? 'School Wall' : 'Class 10-B'}
            </span>
          </button>

          <button
            onClick={() => {
              setShowcaseSlot('p1');
              setScreen('pens');
            }}
            className="flex h-9 items-center justify-between border border-[#e8dfc8]/20 bg-[#101a1f]/90 hover:bg-[#18262d] px-2.5 rounded-[2px]"
          >
            <span className="text-[10px] font-bold uppercase tracking-wider text-[#b9c4c8]">
              Pens
            </span>
            <span className="font-display text-xs font-extrabold tracking-wider text-[#fbbf24] uppercase truncate ml-2">
              Change Pen
            </span>
          </button>
        </div>

        {/* Varsity Amber-Orange Primary FIGHT Button */}
        <button
          onClick={() => {
            if (gameMode === 'online') setScreen('online');
            else onStartLocalMatch();
          }}
          className={`flex w-full items-center justify-center rounded-[2px] bg-[#e07a1f] hover:bg-[#c86512] font-display font-extrabold tracking-widest text-white uppercase shadow-lg active:scale-[0.99] transition-all whitespace-nowrap ${
            compactLandscape ? 'h-10 text-xl' : 'h-12 text-2xl'
          }`}
        >
          {matchFormat === '1v1v1v1' ? 'Fight · 4P FFA' : 'Fight'}
        </button>
      </div>

      <div className="h-1" />
    </div>
  );
};
