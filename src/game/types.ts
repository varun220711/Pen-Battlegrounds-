export type GameMode = 'bot' | 'pass_and_play' | 'online';
export type MatchFormat = '1v1' | '1v1v1v1';
export type RulesMode = 'classic' | 'extreme';
export type ArenaMode = 'open_desk' | 'school_wall';
export type BotDifficulty = 'easy' | 'medium' | 'hard';
export type CameraPreset = 'low' | 'side' | 'top';
export type ShotMode = 'flick' | 'shove';
export type AppScreen = 'lobby' | 'pens' | 'online' | 'playing';
export type PlayerSlot = 'p1' | 'p2' | 'p3' | 'p4';
export type SkillType = 'power' | 'spin' | 'shield';

export const ALL_SLOTS: PlayerSlot[] = ['p1', 'p2', 'p3', 'p4'];

export interface PenSpec {
  id: string;
  name: string;
  shortName: string;
  tagline: string;
  massGrams: number;
  lengthCm: number;
  grip: number;
  simMass: number;
  simLength: number;
  simRadius: number;
  friction: number;
  restitution: number;
  isDoubleBarrel?: boolean;
  barrelOffset?: number;
  primaryColor: string;
  secondaryColor: string;
  accentColor: string;
}

export interface AvatarSpec {
  id: string;
  name: string;
  imageUrl: string;
  fallbackBg: string;
}

export interface BotProfile {
  id: string;
  name: string;
  difficulty: BotDifficulty;
  title: string;
  avatarId: string;
  preferredPenId: string;
  winLines: string[];
  hitLines: string[];
  loseLines: string[];
}

export interface PenBody {
  id: PlayerSlot;
  penId: string;
  x: number;
  z: number;
  y: number;
  angle: number;
  vx: number;
  vz: number;
  vy: number;
  omega: number;
  tiltX: number;
  tiltZ: number;
  tiltVelX: number;
  tiltVelZ: number;
  fallen: boolean;
  fallOrder: number;
  shieldActive?: boolean;
  boostActive?: 'power' | 'spin' | null;
}

export interface FlickInput {
  player: PlayerSlot;
  dirX: number;
  dirZ: number;
  power: number;
  hitOffset: number;
  skill?: SkillType | null;
}

export interface AimPreview {
  active: boolean;
  player: PlayerSlot;
  dirX: number;
  dirZ: number;
  power: number;
  hitOffset: number;
  screenX?: number;
  screenY?: number;
}

export interface PhysicsStepEvents {
  penCollisionIntensity: number;
  wallHitIntensity: number;
  newlyFallen: PlayerSlot[];
  collisionPos?: { x: number; z: number } | null;
}

export interface StrikeSnapshot {
  t: number;
  pens: PenBody[];
  collision?: { x: number; z: number; intensity: number };
  newlyFallen?: PlayerSlot[];
}

export interface MatchPlayerInfo {
  slot: PlayerSlot;
  name: string;
  avatarId: string;
  penId: string;
  score: number;
  connected: boolean;
  ready: boolean;
  isBot?: boolean;
}

export interface RoomStatePayload {
  roomCode: string;
  hostSlot: PlayerSlot;
  format: MatchFormat;
  rules: RulesMode;
  arena: ArenaMode;
  bestOf: number;
  phase: 'waiting' | 'ready' | 'playing' | 'round_over' | 'match_over';
  currentTurn: PlayerSlot;
  roundNumber: number;
  roundWinner: PlayerSlot | 'draw' | null;
  matchWinner: PlayerSlot | null;
  players: Partial<Record<PlayerSlot, MatchPlayerInfo>> & {
    p1: MatchPlayerInfo;
  };
  pens: PenBody[];
}

export interface PresenceOffer {
  offerId: string;
  peerClientId: string;
  peerName: string;
  peerAvatarId: string;
  peerPenId: string;
  waitingForYou?: boolean;
}
