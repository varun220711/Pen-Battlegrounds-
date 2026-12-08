import { getPenSpec } from './pens';
import {
  ArenaMode,
  FlickInput,
  MatchFormat,
  PenBody,
  PhysicsStepEvents,
  PlayerSlot,
  RulesMode,
} from './types';

export const DESK_WIDTH = 13.6; // x in [-6.8, +6.8]
export const DESK_DEPTH = 8.4; // z in [-4.2, +4.2]
export const DESK_HALF_W = DESK_WIDTH / 2;
export const DESK_HALF_D = DESK_DEPTH / 2;
export const FLOOR_Y = -3.6;

function makePen(
  id: PlayerSlot,
  penId: string,
  x: number,
  z: number,
  angle: number
): PenBody {
  return {
    id,
    penId,
    x,
    z,
    y: 0,
    angle,
    vx: 0,
    vz: 0,
    vy: 0,
    omega: 0,
    tiltX: 0,
    tiltZ: 0,
    tiltVelX: 0,
    tiltVelZ: 0,
    fallen: false,
    fallOrder: 0,
    shieldActive: false,
    boostActive: null,
  };
}

export function createInitialPens(
  penIds: string[],
  format: MatchFormat = '1v1'
): PenBody[] {
  if (format === '1v1v1v1') {
    return [
      makePen('p1', penIds[0] || 'butterflow', -3.45, 1.85, Math.PI / 2),
      makePen('p2', penIds[1] || 'achiever', 3.45, -1.85, -Math.PI / 2),
      makePen('p3', penIds[2] || 'uniball', -3.45, -1.85, Math.PI / 2),
      makePen('p4', penIds[3] || 'reynolds', 3.45, 1.85, -Math.PI / 2),
    ];
  }
  return [
    makePen('p1', penIds[0] || 'butterflow', -3.2, 0.0, Math.PI / 2),
    makePen('p2', penIds[1] || 'achiever', 3.2, 0.0, -Math.PI / 2),
  ];
}

export function applyFlickImpulse(
  pen: PenBody,
  flick: FlickInput,
  rules: RulesMode
): void {
  if (pen.fallen) return;
  const spec = getPenSpec(pen.penId);
  const rulesBoost = rules === 'extreme' ? 1.38 : 1.0;
  const skillPowerBoost = flick.skill === 'power' ? 1.36 : 1.0;

  pen.shieldActive = false;
  pen.boostActive =
    flick.skill === 'power' || flick.skill === 'spin' ? flick.skill : null;

  const len = Math.hypot(flick.dirX, flick.dirZ) || 1;
  const nx = flick.dirX / len;
  const nz = flick.dirZ / len;

  const clampedPower = Math.max(0.08, Math.min(1.0, flick.power));
  const impulseMag =
    (3.4 + Math.pow(clampedPower, 1.15) * 15.2) * rulesBoost * skillPowerBoost;

  const invMass = 1 / spec.simMass;
  const inertia = (1 / 12) * spec.simMass * spec.simLength * spec.simLength;

  pen.vx += nx * impulseMag * invMass;
  pen.vz += nz * impulseMag * invMass;

  const axisX = Math.cos(pen.angle);
  const axisZ = Math.sin(pen.angle);
  const effectiveOffset =
    flick.skill === 'spin'
      ? Math.abs(flick.hitOffset) > 0.25
        ? flick.hitOffset
        : flick.hitOffset >= 0
        ? 0.65
        : -0.65
      : flick.hitOffset;
  const s =
    Math.max(-1, Math.min(1, effectiveOffset)) * (spec.simLength * 0.46);
  const rx = axisX * s;
  const rz = axisZ * s;

  const torqueImpulse = rx * (nz * impulseMag) - rz * (nx * impulseMag);
  const spinGain =
    (rules === 'extreme' ? 1.3 : 1.0) * (flick.skill === 'spin' ? 1.75 : 1.0);
  pen.omega += (torqueImpulse / inertia) * spinGain;
}

interface Segment {
  ax: number;
  az: number;
  bx: number;
  bz: number;
  radius: number;
}

function getPenSegments(pen: PenBody): Segment[] {
  const spec = getPenSpec(pen.penId);
  const half = spec.simLength * 0.5;
  const cx = Math.cos(pen.angle);
  const cz = Math.sin(pen.angle);

  if (spec.isDoubleBarrel && spec.barrelOffset) {
    const px = -cz * spec.barrelOffset;
    const pz = cx * spec.barrelOffset;
    const barrelR = spec.simRadius * 0.54;
    return [
      {
        ax: pen.x + px - cx * half,
        az: pen.z + pz - cz * half,
        bx: pen.x + px + cx * half,
        bz: pen.z + pz + cz * half,
        radius: barrelR,
      },
      {
        ax: pen.x - px - cx * half,
        az: pen.z - pz - cz * half,
        bx: pen.x - px + cx * half,
        bz: pen.z - pz + cz * half,
        radius: barrelR,
      },
    ];
  }

  return [
    {
      ax: pen.x - cx * half,
      az: pen.z - cz * half,
      bx: pen.x + cx * half,
      bz: pen.z + cz * half,
      radius: spec.simRadius,
    },
  ];
}

function closestPointsBetweenSegments(
  p1x: number,
  p1z: number,
  q1x: number,
  q1z: number,
  p2x: number,
  p2z: number,
  q2x: number,
  q2z: number
) {
  const d1x = q1x - p1x;
  const d1z = q1z - p1z;
  const d2x = q2x - p2x;
  const d2z = q2z - p2z;
  const rx = p1x - p2x;
  const rz = p1z - p2z;

  const a = d1x * d1x + d1z * d1z;
  const e = d2x * d2x + d2z * d2z;
  const f = d2x * rx + d2z * rz;

  let s = 0;
  let t = 0;
  const EPS = 1e-8;

  if (a <= EPS && e <= EPS) {
    return { c1x: p1x, c1z: p1z, c2x: p2x, c2z: p2z };
  }
  if (a <= EPS) {
    s = 0;
    t = Math.max(0, Math.min(1, f / e));
  } else {
    const c = d1x * rx + d1z * rz;
    if (e <= EPS) {
      t = 0;
      s = Math.max(0, Math.min(1, -c / a));
    } else {
      const b = d1x * d2x + d1z * d2z;
      const denom = a * e - b * b;
      if (denom !== 0) {
        s = Math.max(0, Math.min(1, (b * f - c * e) / denom));
      } else {
        s = 0;
      }
      t = (b * s + f) / e;
      if (t < 0) {
        t = 0;
        s = Math.max(0, Math.min(1, -c / a));
      } else if (t > 1) {
        t = 1;
        s = Math.max(0, Math.min(1, (b - c) / a));
      }
    }
  }

  return {
    c1x: p1x + d1x * s,
    c1z: p1z + d1z * s,
    c2x: p2x + d2x * t,
    c2z: p2z + d2z * t,
  };
}

export function stepPhysics(
  pens: PenBody[],
  dt: number,
  rules: RulesMode,
  arena: ArenaMode
): PhysicsStepEvents {
  const events: PhysicsStepEvents = {
    penCollisionIntensity: 0,
    wallHitIntensity: 0,
    newlyFallen: [],
    collisionPos: null,
  };

  const SUBSTEPS = 8;
  const subDt = dt / SUBSTEPS;

  const specs = pens.map((p) => getPenSpec(p.penId));
  const masses = pens.map((p, i) => specs[i].simMass * (p.shieldActive ? 1.65 : 1.0));
  const invMasses = masses.map((m) => 1 / m);
  const invInertias = masses.map(
    (m, i) => 1 / ((1 / 12) * m * specs[i].simLength * specs[i].simLength)
  );

  const hasSpinBoost = pens.some((p) => p.boostActive === 'spin');
  const restitutionBoost = (rules === 'extreme' ? 0.1 : 0) + (hasSpinBoost ? 0.12 : 0);

  let maxFallOrder = pens.reduce((acc, p) => Math.max(acc, p.fallOrder), 0);

  for (let step = 0; step < SUBSTEPS; step++) {
    for (let i = 0; i < pens.length; i++) {
      const pen = pens[i];
      const spec = specs[i];

      if (!pen.fallen) {
        pen.x += pen.vx * subDt;
        pen.z += pen.vz * subDt;
        pen.angle += pen.omega * subDt;

        const shieldFriction = pen.shieldActive ? 2.1 : 1.0;
        const baseLinDrag = 2.65 * spec.friction * shieldFriction;
        const baseAngDrag = 3.1 * spec.friction * shieldFriction;
        const linFactor = Math.exp(-baseLinDrag * subDt);
        const angFactor = Math.exp(-baseAngDrag * subDt);
        pen.vx *= linFactor;
        pen.vz *= linFactor;
        pen.omega *= angFactor;

        const speed = Math.hypot(pen.vx, pen.vz);
        if (speed < 0.045) {
          pen.vx = 0;
          pen.vz = 0;
        } else {
          const decel = Math.min(
            speed,
            1.35 * spec.friction * shieldFriction * subDt
          );
          pen.vx -= (pen.vx / speed) * decel;
          pen.vz -= (pen.vz / speed) * decel;
        }

        if (Math.abs(pen.omega) < 0.06) {
          pen.omega = 0;
        }

        if (arena === 'school_wall') {
          const wallZ = -DESK_HALF_D + spec.simRadius * 1.15;
          const half = spec.simLength * 0.5;
          const tipZ1 = pen.z + Math.sin(pen.angle) * half;
          const tipZ2 = pen.z - Math.sin(pen.angle) * half;
          const minTipZ = Math.min(tipZ1, tipZ2);
          if (minTipZ < wallZ) {
            const penDepth = wallZ - minTipZ;
            pen.z += penDepth;
            if (pen.vz < 0) {
              const impact = Math.abs(pen.vz);
              events.wallHitIntensity = Math.max(
                events.wallHitIntensity,
                impact / 12
              );
              pen.vz = -pen.vz * (0.72 + restitutionBoost);
              const hitIsTip1 = tipZ1 < tipZ2;
              const rx = Math.cos(pen.angle) * (hitIsTip1 ? half : -half);
              pen.omega += (rx * impact * 1.4) / spec.simMass;
            }
          }
        }

        const offLeft = pen.x < -DESK_HALF_W;
        const offRight = pen.x > DESK_HALF_W;
        const offFront = pen.z > DESK_HALF_D;
        const offBack = arena !== 'school_wall' && pen.z < -DESK_HALF_D;

        if (offLeft || offRight || offFront || offBack) {
          pen.fallen = true;
          maxFallOrder += 1;
          pen.fallOrder = maxFallOrder;
          events.newlyFallen.push(pen.id);
          pen.vy = -0.6;
          pen.tiltVelX =
            (Math.random() - 0.5) * 6 + (offFront ? 5 : offBack ? -5 : 0);
          pen.tiltVelZ =
            (Math.random() - 0.5) * 6 + (offLeft ? 5 : offRight ? -5 : 0);
        }
      } else {
        if (pen.y > FLOOR_Y) {
          pen.vy -= 26.0 * subDt;
          pen.x += pen.vx * subDt;
          pen.z += pen.vz * subDt;
          pen.y += pen.vy * subDt;
          pen.angle += pen.omega * subDt;
          pen.tiltX += pen.tiltVelX * subDt;
          pen.tiltZ += pen.tiltVelZ * subDt;
          if (pen.y <= FLOOR_Y) {
            pen.y = FLOOR_Y;
            pen.vy = 0;
            pen.vx *= 0.2;
            pen.vz *= 0.2;
            pen.omega *= 0.2;
            pen.tiltVelX = 0;
            pen.tiltVelZ = 0;
          }
        }
      }
    }

    // Pairwise rigid-body pen collisions across all standing pens
    for (let i = 0; i < pens.length; i++) {
      const p1 = pens[i];
      if (p1.fallen) continue;
      const spec1 = specs[i];
      const invM1 = invMasses[i];
      const invI1 = invInertias[i];
      const segs1 = getPenSegments(p1);

      for (let j = i + 1; j < pens.length; j++) {
        const p2 = pens[j];
        if (p2.fallen) continue;
        const spec2 = specs[j];
        const invM2 = invMasses[j];
        const invI2 = invInertias[j];
        const segs2 = getPenSegments(p2);

        let bestDist = Infinity;
        let bestContact: {
          c1x: number;
          c1z: number;
          c2x: number;
          c2z: number;
          minDist: number;
        } | null = null;

        for (const s1 of segs1) {
          for (const s2 of segs2) {
            const pts = closestPointsBetweenSegments(
              s1.ax,
              s1.az,
              s1.bx,
              s1.bz,
              s2.ax,
              s2.az,
              s2.bx,
              s2.bz
            );
            const dx = pts.c2x - pts.c1x;
            const dz = pts.c2z - pts.c1z;
            const d = Math.hypot(dx, dz);
            const minDist = s1.radius + s2.radius;
            if (d < minDist && d < bestDist) {
              bestDist = d;
              bestContact = { ...pts, minDist };
            }
          }
        }

        if (bestContact) {
          let nx = bestContact.c2x - bestContact.c1x;
          let nz = bestContact.c2z - bestContact.c1z;
          let dist = Math.hypot(nx, nz);

          if (dist < 1e-5) {
            nx = p2.x - p1.x;
            nz = p2.z - p1.z;
            dist = Math.hypot(nx, nz) || 1;
          }
          nx /= dist;
          nz /= dist;

          const overlap = bestContact.minDist - dist;
          if (overlap > 0) {
            const totalInvM = invM1 + invM2;
            p1.x -= nx * overlap * (invM1 / totalInvM);
            p1.z -= nz * overlap * (invM1 / totalInvM);
            p2.x += nx * overlap * (invM2 / totalInvM);
            p2.z += nz * overlap * (invM2 / totalInvM);
          }

          const cx = (bestContact.c1x + bestContact.c2x) * 0.5;
          const cz = (bestContact.c1z + bestContact.c2z) * 0.5;
          const r1x = cx - p1.x;
          const r1z = cz - p1.z;
          const r2x = cx - p2.x;
          const r2z = cz - p2.z;

          const v1x = p1.vx - p1.omega * r1z;
          const v1z = p1.vz + p1.omega * r1x;
          const v2x = p2.vx - p2.omega * r2z;
          const v2z = p2.vz + p2.omega * r2x;

          const rvx = v2x - v1x;
          const rvz = v2z - v1z;
          const velAlongNormal = rvx * nx + rvz * nz;

          if (velAlongNormal < 0) {
            const e = Math.min(
              0.98,
              (spec1.restitution + spec2.restitution) * 0.5 + restitutionBoost
            );
            const r1CrossN = r1x * nz - r1z * nx;
            const r2CrossN = r2x * nz - r2z * nx;

            const denom =
              invM1 +
              invM2 +
              r1CrossN * r1CrossN * invI1 +
              r2CrossN * r2CrossN * invI2;

            const jImp = (-(1 + e) * velAlongNormal) / denom;
            const jx = jImp * nx;
            const jz = jImp * nz;

            p1.vx -= jx * invM1;
            p1.vz -= jz * invM1;
            p1.omega -= (r1x * jz - r1z * jx) * invI1;

            p2.vx += jx * invM2;
            p2.vz += jz * invM2;
            p2.omega += (r2x * jz - r2z * jx) * invI2;

            const tx = -nz;
            const tz = nx;
            const vt = rvx * tx + rvz * tz;
            const r1CrossT = r1x * tz - r1z * tx;
            const r2CrossT = r2x * tz - r2z * tx;
            const denomT =
              invM1 +
              invM2 +
              r1CrossT * r1CrossT * invI1 +
              r2CrossT * r2CrossT * invI2;
            let jt = -vt / denomT;
            const mu = 0.22;
            jt = Math.max(-mu * jImp, Math.min(mu * jImp, jt));

            const jtx = jt * tx;
            const jtz = jt * tz;
            p1.vx -= jtx * invM1;
            p1.vz -= jtz * invM1;
            p1.omega -= (r1x * jtz - r1z * jtx) * invI1;

            p2.vx += jtx * invM2;
            p2.vz += jtz * invM2;
            p2.omega += (r2x * jtz - r2z * jtx) * invI2;

            const colIntensity = Math.min(1, Math.abs(velAlongNormal) / 14);
            if (colIntensity > events.penCollisionIntensity) {
              events.penCollisionIntensity = colIntensity;
              events.collisionPos = { x: cx, z: cz };
            }
          }
        }
      }
    }
  }

  return events;
}

export function isSimulationSettled(pens: PenBody[]): boolean {
  const moving = (p: PenBody) => {
    if (p.fallen) {
      return p.y > FLOOR_Y + 0.05;
    }
    return Math.hypot(p.vx, p.vz) > 0.01 || Math.abs(p.omega) > 0.01;
  };
  return pens.every((p) => !moving(p));
}

/**
 * Evaluates round outcome after a strike settles.
 * If multiple remaining pens fall in the same strike leaving 0 standing, returns 'draw' (Tie).
 */
export function evaluateRoundWinner(
  pens: PenBody[],
  fallenInStrike: PlayerSlot[] = []
): PlayerSlot | 'draw' | null {
  const standing = pens.filter((p) => !p.fallen);
  if (standing.length >= 2) return null;
  if (standing.length === 0) {
    // All remaining pens fell during the same strike -> Tie!
    return 'draw';
  }
  // If both last survivors fell in the same strike wouldn't have 1 standing,
  // unless safety check: 1 standing pen wins cleanly.
  if (fallenInStrike.includes(standing[0].id)) return 'draw';
  return standing[0].id;
}

export function getNextStandingTurn(
  pens: PenBody[],
  currentTurn: PlayerSlot
): PlayerSlot {
  const order = pens.map((p) => p.id);
  const startIdx = Math.max(0, order.indexOf(currentTurn));
  for (let step = 1; step <= order.length; step++) {
    const candidate = pens[(startIdx + step) % order.length];
    if (candidate && !candidate.fallen) {
      return candidate.id;
    }
  }
  return currentTurn;
}
