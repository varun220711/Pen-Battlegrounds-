import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocket, WebSocketServer } from 'ws';
import { computeBotShot } from './src/game/bot';
import {
  applyFlickImpulse,
  createInitialPens,
  evaluateRoundWinner,
  getNextStandingTurn,
  isSimulationSettled,
  stepPhysics,
} from './src/game/physics';
import {
  ALL_SLOTS,
  AimPreview,
  ArenaMode,
  FlickInput,
  MatchFormat,
  MatchPlayerInfo,
  PlayerSlot,
  RoomStatePayload,
  RulesMode,
} from './src/game/types';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SERVER_BOT_PROFILES = [
  { name: 'Bunty', avatarId: 'bunty', penId: 'reynolds' },
  { name: 'Fatima', avatarId: 'fatima', penId: 'uniball' },
  { name: 'Kabir', avatarId: 'kabir', penId: 'trimax' },
];

interface PresenceClient {
  ws: WebSocket;
  clientId: string;
  name: string;
  avatarId: string;
  penId: string;
  roomCode: string | null;
}

interface PendingOffer {
  offerId: string;
  aId: string;
  bId: string;
  partyRoomCode: string | null;
  acceptedBy: Set<string>;
}

interface ServerRoom {
  state: RoomStatePayload;
  sockets: Partial<Record<PlayerSlot, WebSocket | null>>;
  clientIds: Partial<Record<PlayerSlot, string | null>>;
  simInterval: NodeJS.Timeout | null;
  roundTimer: NodeJS.Timeout | null;
  botTimer: NodeJS.Timeout | null;
  fallenInStrike: PlayerSlot[];
  isPartyRoom: boolean;
}

const rooms = new Map<string, ServerRoom>();
const presence = new Map<string, PresenceClient>();
const offers = new Map<string, PendingOffer>();
const declinedPairs = new Set<string>();

const socketMeta = new WeakMap<
  WebSocket,
  { clientId: string; roomCode?: string; slot?: PlayerSlot }
>();

function pairKey(a: string, b: string): string {
  return a < b ? `${a}::${b}` : `${b}::${a}`;
}

function generateRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) {
    code += chars[Math.floor(Math.random() * chars.length)];
  }
  return rooms.has(code) ? generateRoomCode() : code;
}

function sendJson(ws: WebSocket | null | undefined, type: string, payload: unknown) {
  if (ws && ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify({ type, payload }));
  }
}

function slotsForFormat(format: MatchFormat): PlayerSlot[] {
  return format === '1v1v1v1' ? ALL_SLOTS : ['p1', 'p2'];
}

function broadcastRoom(room: ServerRoom, type: string, payload: unknown) {
  for (const slot of ALL_SLOTS) {
    sendJson(room.sockets[slot], type, payload);
  }
}

function broadcastState(room: ServerRoom) {
  broadcastRoom(room, 'ROOM_STATE', room.state);
}

function stopRoomTimers(room: ServerRoom) {
  if (room.simInterval) {
    clearInterval(room.simInterval);
    room.simInterval = null;
  }
  if (room.roundTimer) {
    clearTimeout(room.roundTimer);
    room.roundTimer = null;
  }
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
}

function syncPresenceOffers() {
  const idleList = Array.from(presence.values()).filter(
    (c) => !c.roomCode && c.ws.readyState === WebSocket.OPEN
  );

  for (let i = 0; i < idleList.length; i++) {
    for (let j = i + 1; j < idleList.length; j++) {
      const a = idleList[i];
      const b = idleList[j];
      if (a.clientId === b.clientId) continue;
      const pk = pairKey(a.clientId, b.clientId);
      if (declinedPairs.has(pk) || offers.has(pk)) continue;

      const offer: PendingOffer = {
        offerId: pk,
        aId: a.clientId,
        bId: b.clientId,
        partyRoomCode: null,
        acceptedBy: new Set(),
      };
      offers.set(pk, offer);

      sendJson(a.ws, 'PRESENCE_MATCH_OFFER', {
        offerId: pk,
        peerClientId: b.clientId,
        peerName: b.name,
        peerAvatarId: b.avatarId,
        peerPenId: b.penId,
        waitingForYou: false,
      });
      sendJson(b.ws, 'PRESENCE_MATCH_OFFER', {
        offerId: pk,
        peerClientId: a.clientId,
        peerName: a.name,
        peerAvatarId: a.avatarId,
        peerPenId: a.penId,
        waitingForYou: false,
      });
    }
  }
}

function clearOffersForClient(clientId: string) {
  for (const [key, offer] of offers.entries()) {
    if (offer.aId === clientId || offer.bId === clientId) {
      const otherId = offer.aId === clientId ? offer.bId : offer.aId;
      const other = presence.get(otherId);
      if (other) {
        sendJson(other.ws, 'OFFER_CANCELLED', { offerId: offer.offerId });
      }
      offers.delete(key);
    }
  }
}

function fillEmptySlotsWithBots(room: ServerRoom) {
  const slots = slotsForFormat(room.state.format);
  let botIdx = 0;
  for (const slot of slots) {
    if (!room.state.players[slot]) {
      const prof = SERVER_BOT_PROFILES[botIdx % SERVER_BOT_PROFILES.length];
      botIdx++;
      room.state.players[slot] = {
        slot,
        name: `${prof.name} (Bot)`,
        avatarId: prof.avatarId,
        penId: prof.penId,
        score: 0,
        connected: true,
        ready: true,
        isBot: true,
      };
      room.sockets[slot] = null;
      room.clientIds[slot] = null;
    }
  }
}

function buildPenIdsForRoom(room: ServerRoom): string[] {
  const slots = slotsForFormat(room.state.format);
  return slots.map((slot, idx) => {
    return (
      room.state.players[slot]?.penId ??
      SERVER_BOT_PROFILES[idx % SERVER_BOT_PROFILES.length].penId
    );
  });
}

function scheduleBotTurnIfNeeded(room: ServerRoom, isRoundStart = false) {
  if (room.botTimer) {
    clearTimeout(room.botTimer);
    room.botTimer = null;
  }
  if (room.state.phase !== 'playing' || room.simInterval) return;

  const turnSlot = room.state.currentTurn;
  const activePlayer = room.state.players[turnSlot];
  if (!activePlayer || !activePlayer.isBot) return;

  const delay = isRoundStart ? 2850 : 850;
  room.botTimer = setTimeout(() => {
    room.botTimer = null;
    if (room.state.phase !== 'playing' || room.simInterval) return;
    if (room.state.currentTurn !== turnSlot) return;

    const pen = room.state.pens.find((p) => p.id === turnSlot);
    if (!pen || pen.fallen) return;

    const shot = computeBotShot(
      turnSlot,
      room.state.pens,
      'medium',
      room.state.rules,
      room.state.arena
    );
    applyFlickImpulse(pen, shot, room.state.rules);
    room.fallenInStrike = [];

    broadcastRoom(room, 'FLICK_EXECUTED', {
      flick: shot,
      pens: room.state.pens,
    });
    runServerSimulation(room);
  }, delay);
}

function startNextRound(room: ServerRoom) {
  stopRoomTimers(room);
  const penIds = buildPenIdsForRoom(room);
  room.state.pens = createInitialPens(penIds, room.state.format);
  room.state.roundWinner = null;
  room.state.phase = 'playing';
  const slots = slotsForFormat(room.state.format);
  room.state.currentTurn = slots[(room.state.roundNumber - 1) % slots.length];
  room.fallenInStrike = [];
  broadcastState(room);
  scheduleBotTurnIfNeeded(room, true);
}

function runServerSimulation(room: ServerRoom) {
  if (room.simInterval) clearInterval(room.simInterval);
  const STEP_MS = 16;
  let tickCount = 0;

  room.simInterval = setInterval(() => {
    const events = stepPhysics(
      room.state.pens,
      STEP_MS / 1000,
      room.state.rules,
      room.state.arena
    );
    if (events.newlyFallen.length > 0) {
      for (const fallenSlot of events.newlyFallen) {
        if (!room.fallenInStrike.includes(fallenSlot)) {
          room.fallenInStrike.push(fallenSlot);
        }
      }
    }
    tickCount++;

    if (
      tickCount % 3 === 0 ||
      events.penCollisionIntensity > 0 ||
      events.newlyFallen.length > 0
    ) {
      broadcastRoom(room, 'PHYSICS_SYNC', {
        pens: room.state.pens,
        events,
      });
    }

    if (isSimulationSettled(room.state.pens)) {
      if (room.simInterval) {
        clearInterval(room.simInterval);
        room.simInterval = null;
      }

      const roundWinner = evaluateRoundWinner(room.state.pens, room.fallenInStrike);
      if (roundWinner) {
        room.state.roundWinner = roundWinner;
        if (roundWinner !== 'draw') {
          const winnerInfo = room.state.players[roundWinner];
          if (winnerInfo) winnerInfo.score += 1;
        }

        const needed = Math.ceil(room.state.bestOf / 2);
        const slots = slotsForFormat(room.state.format);
        const champ = slots.find((s) => (room.state.players[s]?.score ?? 0) >= needed);

        if (champ) {
          room.state.phase = 'match_over';
          room.state.matchWinner = champ;
        } else {
          room.state.phase = 'round_over';
          room.roundTimer = setTimeout(() => {
            room.state.roundNumber += 1;
            startNextRound(room);
          }, 2600);
        }
        broadcastState(room);
      } else {
        room.state.currentTurn = getNextStandingTurn(
          room.state.pens,
          room.state.currentTurn
        );
        broadcastState(room);
        scheduleBotTurnIfNeeded(room, false);
      }
    }
  }, STEP_MS);
}

function joinClientIntoRoom(
  room: ServerRoom,
  ws: WebSocket,
  clientId: string,
  name: string,
  avatarId: string,
  penId: string
): PlayerSlot | null {
  const slots = slotsForFormat(room.state.format);

  // Reconnect check
  for (const slot of slots) {
    if (room.clientIds[slot] === clientId && room.state.players[slot]) {
      room.sockets[slot] = ws;
      room.state.players[slot]!.connected = true;
      room.state.players[slot]!.isBot = false;
      const pEntry = presence.get(clientId);
      if (pEntry) pEntry.roomCode = room.state.roomCode;
      socketMeta.set(ws, { clientId, roomCode: room.state.roomCode, slot });
      sendJson(ws, 'JOINED_ROOM', { slot, state: room.state });
      broadcastState(room);
      return slot;
    }
  }

  // Find first empty or bot-filled waiting slot
  const openSlot = slots.find(
    (s) =>
      !room.state.players[s] ||
      (room.state.phase === 'waiting' && room.state.players[s]?.isBot)
  );
  if (!openSlot) return null;

  room.clientIds[openSlot] = clientId;
  room.sockets[openSlot] = ws;
  room.state.players[openSlot] = {
    slot: openSlot,
    name,
    avatarId,
    penId,
    score: 0,
    connected: true,
    ready: true,
    isBot: false,
  };

  room.state.pens = createInitialPens(buildPenIdsForRoom(room), room.state.format);

  const pEntry = presence.get(clientId);
  if (pEntry) pEntry.roomCode = room.state.roomCode;

  socketMeta.set(ws, { clientId, roomCode: room.state.roomCode, slot: openSlot });
  sendJson(ws, 'JOINED_ROOM', { slot: openSlot, state: room.state });
  return openSlot;
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size, online: presence.size });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws' });

  wss.on('connection', (ws) => {
    ws.on('message', (raw) => {
      let msg: { type: string; payload?: Record<string, unknown> };
      try {
        msg = JSON.parse(String(raw));
      } catch {
        return;
      }

      const payload = msg.payload ?? {};

      if (msg.type === 'REGISTER_PRESENCE') {
        const clientId = String(payload.clientId || Math.random().toString(36).slice(2));
        const name = String(payload.name || 'Player').trim().slice(0, 18) || 'Player';
        const avatarId = String(payload.avatarId || 'arjun');
        const penId = String(payload.penId || 'butterflow');

        const existingMeta = socketMeta.get(ws);
        presence.set(clientId, {
          ws,
          clientId,
          name,
          avatarId,
          penId,
          roomCode: existingMeta?.roomCode ?? null,
        });
        socketMeta.set(ws, {
          clientId,
          roomCode: existingMeta?.roomCode,
          slot: existingMeta?.slot,
        });

        // Re-deliver any pending offer waiting for this client
        for (const offer of offers.values()) {
          if (offer.aId === clientId || offer.bId === clientId) {
            const peerId = offer.aId === clientId ? offer.bId : offer.aId;
            const peer = presence.get(peerId);
            if (peer && !offer.acceptedBy.has(clientId)) {
              sendJson(ws, 'PRESENCE_MATCH_OFFER', {
                offerId: offer.offerId,
                peerClientId: peer.clientId,
                peerName: peer.name,
                peerAvatarId: peer.avatarId,
                peerPenId: peer.penId,
                waitingForYou: offer.acceptedBy.has(peerId),
              });
            }
          }
        }

        syncPresenceOffers();
        return;
      }

      if (msg.type === 'DECLINE_MATCH_OFFER') {
        const meta = socketMeta.get(ws);
        const offerId = String(payload.offerId || '');
        const offer = offers.get(offerId);
        if (!meta || !offer) return;

        declinedPairs.add(offerId);
        const otherId = offer.aId === meta.clientId ? offer.bId : offer.aId;
        const other = presence.get(otherId);
        if (other) {
          sendJson(other.ws, 'OFFER_CANCELLED', { offerId });
        }
        offers.delete(offerId);
        return;
      }

      if (msg.type === 'ACCEPT_MATCH_OFFER') {
        const meta = socketMeta.get(ws);
        const offerId = String(payload.offerId || '');
        const offer = offers.get(offerId);
        if (!meta || !offer) return;

        const self = presence.get(meta.clientId);
        const peerId = offer.aId === meta.clientId ? offer.bId : offer.aId;
        const peer = presence.get(peerId);
        if (!self) return;

        offer.acceptedBy.add(self.clientId);

        if (!offer.partyRoomCode) {
          const roomCode = generateRoomCode();
          const p1: MatchPlayerInfo = {
            slot: 'p1',
            name: self.name,
            avatarId: self.avatarId,
            penId: self.penId,
            score: 0,
            connected: true,
            ready: true,
            isBot: false,
          };
          const room: ServerRoom = {
            state: {
              roomCode,
              hostSlot: 'p1',
              format: '1v1',
              rules: 'classic',
              arena: 'open_desk',
              bestOf: 3,
              phase: 'waiting',
              currentTurn: 'p1',
              roundNumber: 1,
              roundWinner: null,
              matchWinner: null,
              players: { p1 },
              pens: createInitialPens([self.penId, 'achiever'], '1v1'),
            },
            sockets: { p1: ws },
            clientIds: { p1: self.clientId },
            simInterval: null,
            roundTimer: null,
            botTimer: null,
            fallenInStrike: [],
            isPartyRoom: true,
          };
          rooms.set(roomCode, room);
          offer.partyRoomCode = roomCode;
          self.roomCode = roomCode;
          socketMeta.set(ws, { clientId: self.clientId, roomCode, slot: 'p1' });
          sendJson(ws, 'JOINED_ROOM', { slot: 'p1', state: room.state });

          if (peer && peer.ws.readyState === WebSocket.OPEN) {
            sendJson(peer.ws, 'PRESENCE_MATCH_OFFER', {
              offerId,
              peerClientId: self.clientId,
              peerName: self.name,
              peerAvatarId: self.avatarId,
              peerPenId: self.penId,
              waitingForYou: true,
            });
          }
        } else {
          const room = rooms.get(offer.partyRoomCode);
          offers.delete(offerId);
          if (room) {
            joinClientIntoRoom(
              room,
              ws,
              self.clientId,
              self.name,
              self.avatarId,
              self.penId
            );
            broadcastState(room);
          }
        }
        return;
      }

      if (msg.type === 'CREATE_ROOM') {
        const clientId = String(payload.clientId || Math.random().toString(36).slice(2));
        const name = String(payload.name || 'Player 1').trim().slice(0, 18) || 'Player 1';
        const avatarId = String(payload.avatarId || 'arjun');
        const penId = String(payload.penId || 'butterflow');
        const rules: RulesMode = payload.rules === 'extreme' ? 'extreme' : 'classic';
        const arena: ArenaMode = payload.arena === 'school_wall' ? 'school_wall' : 'open_desk';
        const format: MatchFormat = payload.format === '1v1v1v1' ? '1v1v1v1' : '1v1';
        const bestOf = payload.bestOf === 5 ? 5 : 3;

        clearOffersForClient(clientId);
        const roomCode = generateRoomCode();
        const p1: MatchPlayerInfo = {
          slot: 'p1',
          name,
          avatarId,
          penId,
          score: 0,
          connected: true,
          ready: true,
          isBot: false,
        };

        const room: ServerRoom = {
          state: {
            roomCode,
            hostSlot: 'p1',
            format,
            rules,
            arena,
            bestOf,
            phase: 'waiting',
            currentTurn: 'p1',
            roundNumber: 1,
            roundWinner: null,
            matchWinner: null,
            players: { p1 },
            pens: createInitialPens([penId], format),
          },
          sockets: { p1: ws },
          clientIds: { p1: clientId },
          simInterval: null,
          roundTimer: null,
          botTimer: null,
          fallenInStrike: [],
          isPartyRoom: format === '1v1v1v1',
        };

        const pEntry = presence.get(clientId);
        if (pEntry) pEntry.roomCode = roomCode;

        rooms.set(roomCode, room);
        socketMeta.set(ws, { clientId, roomCode, slot: 'p1' });
        sendJson(ws, 'JOINED_ROOM', { slot: 'p1', state: room.state });
        return;
      }

      if (msg.type === 'JOIN_ROOM') {
        const code = String(payload.roomCode || '').trim().toUpperCase();
        const room = rooms.get(code);
        if (!room) {
          sendJson(ws, 'ROOM_ERROR', { message: 'Room not found. Check the code and try again.' });
          return;
        }

        const clientId = String(payload.clientId || Math.random().toString(36).slice(2));
        const name = String(payload.name || 'Player').trim().slice(0, 18) || 'Player';
        const avatarId = String(payload.avatarId || 'fatima');
        const penId = String(payload.penId || 'achiever');

        clearOffersForClient(clientId);

        const assignedSlot = joinClientIntoRoom(room, ws, clientId, name, avatarId, penId);
        if (!assignedSlot) {
          sendJson(ws, 'ROOM_ERROR', { message: 'Room is already full.' });
          return;
        }

        const slots = slotsForFormat(room.state.format);
        const humanCount = slots.filter(
          (s) => room.state.players[s] && !room.state.players[s]!.isBot
        ).length;

        // Auto-start standard 1v1 code rooms on 2nd player, or when 4/4 fill 1v1v1v1
        if (
          room.state.phase === 'waiting' &&
          ((room.state.format === '1v1' && !room.isPartyRoom && humanCount >= 2) ||
            (room.state.format === '1v1v1v1' && humanCount >= 4))
        ) {
          room.state.phase = 'playing';
          room.state.roundNumber = 1;
          room.state.currentTurn = 'p1';
          room.state.pens = createInitialPens(buildPenIdsForRoom(room), room.state.format);
        }

        broadcastState(room);
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta || !meta.roomCode || !meta.slot) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (msg.type === 'SELECT_PEN') {
        const penId = String(payload.penId || 'butterflow');
        const info = room.state.players[meta.slot];
        if (info) {
          info.penId = penId;
        }
        const penBody = room.state.pens.find((p) => p.id === meta.slot);
        if (penBody) {
          penBody.penId = penId;
        }
        broadcastState(room);
        return;
      }

      if (msg.type === 'UPDATE_SETTINGS' && meta.slot === 'p1') {
        if (payload.rules === 'classic' || payload.rules === 'extreme') {
          room.state.rules = payload.rules;
        }
        if (payload.arena === 'open_desk' || payload.arena === 'school_wall') {
          room.state.arena = payload.arena;
        }
        if (payload.bestOf === 3 || payload.bestOf === 5) {
          room.state.bestOf = payload.bestOf;
        }
        if (
          room.state.phase === 'waiting' &&
          (payload.format === '1v1' || payload.format === '1v1v1v1')
        ) {
          room.state.format = payload.format;
          room.state.pens = createInitialPens(buildPenIdsForRoom(room), room.state.format);
        }
        broadcastState(room);
        return;
      }

      if (msg.type === 'START_PARTY_MATCH' && meta.slot === 'p1') {
        if (room.state.phase !== 'waiting') return;
        fillEmptySlotsWithBots(room);
        room.state.roundNumber = 1;
        room.state.matchWinner = null;
        startNextRound(room);
        return;
      }

      if (msg.type === 'LEAVE_ROOM') {
        if (room.sockets[meta.slot] === ws) {
          room.sockets[meta.slot] = null;
          if (room.state.players[meta.slot]) {
            room.state.players[meta.slot]!.connected = false;
          }
        }
        const pEntry = presence.get(meta.clientId);
        if (pEntry) pEntry.roomCode = null;
        socketMeta.set(ws, { clientId: meta.clientId });
        broadcastState(room);
        syncPresenceOffers();
        return;
      }

      if (msg.type === 'AIM_UPDATE') {
        if (
          room.state.phase !== 'playing' ||
          room.state.currentTurn !== meta.slot ||
          room.simInterval
        ) {
          return;
        }
        for (const slot of ALL_SLOTS) {
          if (slot !== meta.slot) {
            sendJson(room.sockets[slot], 'REMOTE_AIM', payload as unknown as AimPreview | null);
          }
        }
        return;
      }

      if (msg.type === 'ACTIVATE_SHIELD') {
        if (
          room.state.phase !== 'playing' ||
          room.state.currentTurn !== meta.slot ||
          room.simInterval
        ) {
          return;
        }
        const pen = room.state.pens.find((p) => p.id === meta.slot);
        if (pen) pen.shieldActive = true;
        broadcastState(room);
        return;
      }

      if (msg.type === 'FLICK') {
        if (
          room.state.phase !== 'playing' ||
          room.state.currentTurn !== meta.slot ||
          room.simInterval
        ) {
          return;
        }
        const skillVal =
          payload.skill === 'power' || payload.skill === 'spin' || payload.skill === 'shield'
            ? payload.skill
            : null;
        const flick: FlickInput = {
          player: meta.slot,
          dirX: Number(payload.dirX) || 0,
          dirZ: Number(payload.dirZ) || 0,
          power: Math.max(0.08, Math.min(1, Number(payload.power) || 0.5)),
          hitOffset: Math.max(-1, Math.min(1, Number(payload.hitOffset) || 0)),
          skill: skillVal,
        };

        const pen = room.state.pens.find((p) => p.id === meta.slot);
        if (!pen || pen.fallen) return;
        applyFlickImpulse(pen, flick, room.state.rules);
        room.fallenInStrike = [];

        broadcastRoom(room, 'FLICK_EXECUTED', {
          flick,
          pens: room.state.pens,
        });
        runServerSimulation(room);
        return;
      }

      if (msg.type === 'EMOTE') {
        const text = String(payload.text || '').slice(0, 48);
        if (!text) return;
        broadcastRoom(room, 'REMOTE_EMOTE', {
          slot: meta.slot,
          text,
        });
        return;
      }

      if (msg.type === 'REMATCH') {
        stopRoomTimers(room);
        for (const slot of ALL_SLOTS) {
          const info = room.state.players[slot];
          if (info) info.score = 0;
        }
        room.state.roundNumber = 1;
        room.state.matchWinner = null;
        startNextRound(room);
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta) return;

      const pEntry = presence.get(meta.clientId);
      if (pEntry && pEntry.ws === ws) {
        presence.delete(meta.clientId);
      }
      clearOffersForClient(meta.clientId);

      if (!meta.roomCode || !meta.slot) return;
      const room = rooms.get(meta.roomCode);
      if (!room) return;

      if (room.sockets[meta.slot] === ws) {
        room.sockets[meta.slot] = null;
        const info = room.state.players[meta.slot];
        if (info) {
          info.connected = false;
        }
      }
      broadcastState(room);

      const anyConnected = ALL_SLOTS.some(
        (s) => room.sockets[s] && room.sockets[s]!.readyState === WebSocket.OPEN
      );
      if (!anyConnected) {
        const codeToClean = meta.roomCode;
        setTimeout(() => {
          const current = rooms.get(codeToClean);
          if (!current) return;
          const stillAlive = ALL_SLOTS.some(
            (s) => current.sockets[s] && current.sockets[s]!.readyState === WebSocket.OPEN
          );
          if (!stillAlive) {
            stopRoomTimers(current);
            rooms.delete(codeToClean);
          }
        }, 120_000);
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const port = Number(process.env.PORT) || 3000;
  server.listen(port, '0.0.0.0', () => {
    console.log(`Pen Fight server running on http://0.0.0.0:${port}`);
  });
}

startServer();
