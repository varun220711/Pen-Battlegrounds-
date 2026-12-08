import {
  applyFlickImpulse,
  DESK_HALF_D,
  DESK_HALF_W,
  stepPhysics,
} from './physics';
import {
  ArenaMode,
  BotDifficulty,
  FlickInput,
  PenBody,
  PlayerSlot,
  RulesMode,
} from './types';

function clonePens(pens: PenBody[]): PenBody[] {
  return pens.map((p) => ({ ...p }));
}

function edgeDangerDistance(pen: PenBody, arena: ArenaMode): number {
  const dx = DESK_HALF_W - Math.abs(pen.x);
  const dzFront = DESK_HALF_D - pen.z;
  const dzBack = arena === 'school_wall' ? 99 : DESK_HALF_D + pen.z;
  return Math.min(dx, dzFront, dzBack);
}

/**
 * Simulates candidate shots for any bot slot against 1..3 standing opponents.
 */
export function computeBotShot(
  botSlot: PlayerSlot,
  pens: PenBody[],
  difficulty: BotDifficulty,
  rules: RulesMode,
  arena: ArenaMode
): FlickInput {
  const self = pens.find((p) => p.id === botSlot) ?? pens[0];
  const opponents = pens.filter((p) => p.id !== botSlot && !p.fallen);
  const nearestTarget =
    opponents.sort(
      (a, b) =>
        Math.hypot(a.x - self.x, a.z - self.z) -
        Math.hypot(b.x - self.x, b.z - self.z)
    )[0] ?? self;

  const baseDx = nearestTarget.x - self.x;
  const baseDz = nearestTarget.z - self.z;
  const baseAngle = Math.atan2(baseDz, baseDx);

  if (difficulty === 'easy') {
    const jitter = (Math.random() - 0.5) * 0.42;
    const angle = baseAngle + jitter;
    return {
      player: botSlot,
      dirX: Math.cos(angle),
      dirZ: Math.sin(angle),
      power: 0.45 + Math.random() * 0.4,
      hitOffset: (Math.random() - 0.5) * 0.5,
    };
  }

  const angleOffsets =
    difficulty === 'hard'
      ? [-0.28, -0.18, -0.1, -0.04, 0, 0.04, 0.1, 0.18, 0.28]
      : [-0.22, -0.1, 0, 0.1, 0.22];
  const powers = difficulty === 'hard' ? [0.58, 0.78, 0.96] : [0.55, 0.8];
  const hitOffsets = difficulty === 'hard' ? [-0.4, 0, 0.4] : [0];

  let bestScore = -Infinity;
  let bestInput: FlickInput = {
    player: botSlot,
    dirX: Math.cos(baseAngle),
    dirZ: Math.sin(baseAngle),
    power: 0.72,
    hitOffset: 0,
  };

  for (const aOff of angleOffsets) {
    for (const power of powers) {
      for (const hitOffset of hitOffsets) {
        const simPens = clonePens(pens);
        const simSelf = simPens.find((p) => p.id === botSlot)!;
        const ang = baseAngle + aOff;
        const candidate: FlickInput = {
          player: botSlot,
          dirX: Math.cos(ang),
          dirZ: Math.sin(ang),
          power,
          hitOffset,
        };

        applyFlickImpulse(simSelf, candidate, rules);

        for (let f = 0; f < 20; f++) {
          stepPhysics(simPens, 1 / 18, rules, arena);
          if (simSelf.fallen) break;
        }

        let score = 0;
        const simOpps = simPens.filter((p) => p.id !== botSlot);
        const knockedOutCount = simOpps.filter((o) => {
          const orig = pens.find((p) => p.id === o.id);
          return orig && !orig.fallen && o.fallen;
        }).length;

        if (simSelf.fallen) {
          score -= 1200;
          if (knockedOutCount > 0) score += 250;
        } else {
          score += knockedOutCount * 1000;
          const standingOpps = simOpps.filter((o) => !o.fallen);
          let bestOppDanger = 0;
          let minDist = Infinity;
          for (const opp of standingOpps) {
            bestOppDanger = Math.max(
              bestOppDanger,
              Math.max(0, 4.0 - edgeDangerDistance(opp, arena))
            );
            minDist = Math.min(minDist, Math.hypot(opp.x - simSelf.x, opp.z - simSelf.z));
          }
          const selfSafety = edgeDangerDistance(simSelf, arena);
          score += bestOppDanger * 45 + selfSafety * 18 - (Number.isFinite(minDist) ? minDist * 4 : 0);
        }

        if (difficulty === 'medium') {
          score += (Math.random() - 0.5) * 40;
        }

        if (score > bestScore) {
          bestScore = score;
          bestInput = candidate;
        }
      }
    }
  }

  return bestInput;
}
