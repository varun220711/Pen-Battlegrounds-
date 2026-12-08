import { AvatarSpec, BotProfile, PenSpec } from './types';

export const AVATARS: AvatarSpec[] = [
  {
    id: 'arjun',
    name: 'Arjun',
    imageUrl: '/src/assets/images/avatar_player_arjun_1796567020143.jpg',
    fallbackBg: '#3b82f6',
  },
  {
    id: 'bunty',
    name: 'Bunty',
    imageUrl: '/src/assets/images/avatar_rival_bunty_1796567020773.jpg',
    fallbackBg: '#eab308',
  },
  {
    id: 'fatima',
    name: 'Fatima',
    imageUrl: '/src/assets/images/avatar_rival_fatima_1796567021086.jpg',
    fallbackBg: '#10b981',
  },
  {
    id: 'kabir',
    name: 'Kabir',
    imageUrl: '/src/assets/images/avatar_boss_trimax_1796567022346.jpg',
    fallbackBg: '#ef4444',
  },
];

export const PENS: PenSpec[] = [
  {
    id: 'butterflow',
    name: 'Cello Butterflow Simply',
    shortName: 'Butterflow',
    tagline: 'Balanced classroom staple with crisp glide',
    massGrams: 8.8,
    lengthCm: 14.4,
    grip: 0.88,
    simMass: 1.0,
    simLength: 2.55,
    simRadius: 0.125,
    friction: 1.0,
    restitution: 0.82,
    primaryColor: '#1d6ce0',
    secondaryColor: '#60a5fa',
    accentColor: '#d1d5db',
  },
  {
    id: 'achiever',
    name: 'Add Gel Achiever',
    shortName: 'Achiever',
    tagline: 'Rubberized grip holds the edge under pressure',
    massGrams: 9.3,
    lengthCm: 14.6,
    grip: 0.93,
    simMass: 1.08,
    simLength: 2.58,
    simRadius: 0.13,
    friction: 1.08,
    restitution: 0.78,
    primaryColor: '#cbd5e1',
    secondaryColor: '#1e293b',
    accentColor: '#94a3b8',
  },
  {
    id: 'uniball',
    name: 'Uni-Ball Eye Fine',
    shortName: 'Uni-Ball',
    tagline: 'Dense barrel built for surgical snipes',
    massGrams: 11.2,
    lengthCm: 13.8,
    grip: 0.87,
    simMass: 1.24,
    simLength: 2.44,
    simRadius: 0.138,
    friction: 0.96,
    restitution: 0.84,
    primaryColor: '#d6d3d1',
    secondaryColor: '#292524',
    accentColor: '#2563eb',
  },
  {
    id: 'trimax',
    name: 'Tape Monster (2× Trimax)',
    shortName: 'Trimax ×2',
    tagline: 'Double-taped backbencher juggernaut',
    massGrams: 22.6,
    lengthCm: 14.6,
    grip: 0.89,
    simMass: 1.95,
    simLength: 2.58,
    simRadius: 0.22,
    isDoubleBarrel: true,
    barrelOffset: 0.12,
    friction: 1.12,
    restitution: 0.76,
    primaryColor: '#0f172a',
    secondaryColor: '#f8fafc',
    accentColor: '#38bdf8',
  },
  {
    id: 'reynolds',
    name: 'Reynolds 045 Carbure',
    shortName: 'Reynolds 045',
    tagline: 'Featherweight speedster with wild spin',
    massGrams: 7.9,
    lengthCm: 14.1,
    grip: 0.85,
    simMass: 0.9,
    simLength: 2.48,
    simRadius: 0.118,
    friction: 0.92,
    restitution: 0.86,
    primaryColor: '#f8fafc',
    secondaryColor: '#1d4ed8',
    accentColor: '#1e40af',
  },
  {
    id: 'parker',
    name: 'Parker Jotter Steel',
    shortName: 'Jotter Steel',
    tagline: 'Low-friction brushed steel missile',
    massGrams: 15.4,
    lengthCm: 13.0,
    grip: 0.78,
    simMass: 1.52,
    simLength: 2.32,
    simRadius: 0.128,
    friction: 0.84,
    restitution: 0.88,
    primaryColor: '#e2e8f0',
    secondaryColor: '#94a3b8',
    accentColor: '#f59e0b',
  },
];

export const BOT_PROFILES: BotProfile[] = [
  {
    id: 'bunty',
    name: 'Bunty',
    difficulty: 'easy',
    title: 'Front-Row Challenger',
    avatarId: 'bunty',
    preferredPenId: 'reynolds',
    winLines: [
      'Haha! Wait till recess, rematch!',
      'Guess the desk always wins this round.',
    ],
    hitLines: [
      'Whoa, close one!',
      'Not bad, watch this spin!',
      'Easy now, my mom bought me that pen!',
    ],
    loseLines: [
      'Arre yaar! My cap flew off!',
      'Okay okay, lucky flick!',
    ],
  },
  {
    id: 'fatima',
    name: 'Fatima',
    difficulty: 'medium',
    title: 'Geometry Whiz',
    avatarId: 'fatima',
    preferredPenId: 'uniball',
    winLines: [
      'Pure angle calculation. Better luck next round!',
      'Clean knock-off!',
    ],
    hitLines: [
      'Calculated bounce.',
      'Hold that corner!',
      'You left your tail open.',
    ],
    loseLines: [
      'Nice torque on that shot.',
      'Didn’t expect that rebound!',
    ],
  },
  {
    id: 'kabir',
    name: 'Kabir',
    difficulty: 'hard',
    title: 'Backbench Champion',
    avatarId: 'kabir',
    preferredPenId: 'trimax',
    winLines: [
      'Nobody beats the Double Trimax on the last bench!',
      'Pack up your pencil box!',
    ],
    hitLines: [
      'Brace for impact.',
      'Heavyweight coming through!',
      'You’re hanging by a thread!',
    ],
    loseLines: [
      'Respect! You actually knocked the Tape Monster off.',
      'Alright, you earned the backbench title.',
    ],
  },
];

export function getPenSpec(id: string): PenSpec {
  return PENS.find((p) => p.id === id) ?? PENS[0];
}

export function getAvatarSpec(id: string): AvatarSpec {
  return AVATARS.find((a) => a.id === id) ?? AVATARS[0];
}

export const QUICK_EMOTES = [
  'Nice shot!',
  'Close call!',
  'Watch this spin',
  'Oof!',
  'Rematch?',
];
