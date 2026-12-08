import {
  AimPreview,
  ArenaMode,
  MatchFormat,
  PenBody,
  PhysicsStepEvents,
  PlayerSlot,
  PresenceOffer,
  RoomStatePayload,
  RulesMode,
} from './types';

export interface MultiplayerCallbacks {
  onConnected: () => void;
  onDisconnected: () => void;
  onPresenceOffer: (offer: PresenceOffer) => void;
  onOfferCancelled: (offerId: string) => void;
  onJoinedRoom: (slot: PlayerSlot, state: RoomStatePayload) => void;
  onRoomState: (state: RoomStatePayload) => void;
  onFlickExecuted: (pens: PenBody[]) => void;
  onPhysicsSync: (pens: PenBody[], events: PhysicsStepEvents) => void;
  onRemoteAim: (preview: AimPreview | null) => void;
  onRemoteEmote: (slot: PlayerSlot, text: string) => void;
  onError: (message: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private connectPromise: Promise<void> | null = null;
  private callbacks: MultiplayerCallbacks;
  private clientId: string;
  private lastAimSent = 0;

  constructor(callbacks: MultiplayerCallbacks) {
    this.callbacks = callbacks;
    const saved =
      typeof sessionStorage !== 'undefined'
        ? sessionStorage.getItem('penfight_client_id')
        : null;
    if (saved) {
      this.clientId = saved;
    } else {
      this.clientId = Math.random().toString(36).slice(2) + Date.now().toString(36);
      if (typeof sessionStorage !== 'undefined') {
        sessionStorage.setItem('penfight_client_id', this.clientId);
      }
    }
  }

  public connect(): Promise<void> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve();
    }
    if (this.connectPromise) {
      return this.connectPromise;
    }

    this.connectPromise = new Promise((resolve, reject) => {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const url = `${protocol}//${window.location.host}/ws`;
      const ws = new WebSocket(url);
      this.ws = ws;

      ws.onopen = () => {
        this.connectPromise = null;
        this.callbacks.onConnected();
        resolve();
      };

      ws.onerror = () => {
        this.connectPromise = null;
        reject(new Error('Could not connect to multiplayer server.'));
      };

      ws.onclose = () => {
        this.connectPromise = null;
        if (this.ws === ws) this.ws = null;
        this.callbacks.onDisconnected();
      };

      ws.onmessage = (event) => {
        try {
          const msg = JSON.parse(String(event.data));
          switch (msg.type) {
            case 'PRESENCE_MATCH_OFFER':
              this.callbacks.onPresenceOffer(msg.payload);
              break;
            case 'OFFER_CANCELLED':
              this.callbacks.onOfferCancelled(msg.payload.offerId);
              break;
            case 'JOINED_ROOM':
              this.callbacks.onJoinedRoom(msg.payload.slot, msg.payload.state);
              break;
            case 'ROOM_STATE':
              this.callbacks.onRoomState(msg.payload);
              break;
            case 'FLICK_EXECUTED':
              this.callbacks.onFlickExecuted(msg.payload.pens);
              break;
            case 'PHYSICS_SYNC':
              this.callbacks.onPhysicsSync(msg.payload.pens, msg.payload.events);
              break;
            case 'REMOTE_AIM':
              this.callbacks.onRemoteAim(msg.payload);
              break;
            case 'REMOTE_EMOTE':
              this.callbacks.onRemoteEmote(msg.payload.slot, msg.payload.text);
              break;
            case 'ROOM_ERROR':
              this.callbacks.onError(msg.payload.message);
              break;
          }
        } catch {
          // ignore malformed messages
        }
      };
    });

    return this.connectPromise;
  }

  private send(type: string, payload: Record<string, unknown>) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ type, payload }));
    }
  }

  public async registerPresence(opts: {
    name: string;
    avatarId: string;
    penId: string;
  }) {
    await this.connect();
    this.send('REGISTER_PRESENCE', { ...opts, clientId: this.clientId });
  }

  public acceptMatchOffer(offerId: string) {
    this.send('ACCEPT_MATCH_OFFER', { offerId });
  }

  public declineMatchOffer(offerId: string) {
    this.send('DECLINE_MATCH_OFFER', { offerId });
  }

  public async createRoom(opts: {
    name: string;
    avatarId: string;
    penId: string;
    format: MatchFormat;
    rules: RulesMode;
    arena: ArenaMode;
    bestOf: number;
  }) {
    await this.connect();
    this.send('CREATE_ROOM', { ...opts, clientId: this.clientId });
  }

  public async joinRoom(opts: {
    roomCode: string;
    name: string;
    avatarId: string;
    penId: string;
  }) {
    await this.connect();
    this.send('JOIN_ROOM', { ...opts, clientId: this.clientId });
  }

  public updateSettings(opts: {
    format?: MatchFormat;
    rules?: RulesMode;
    arena?: ArenaMode;
    bestOf?: number;
  }) {
    this.send('UPDATE_SETTINGS', opts);
  }

  public startPartyMatch() {
    this.send('START_PARTY_MATCH', {});
  }

  public leaveRoom() {
    this.send('LEAVE_ROOM', {});
  }

  public selectPen(penId: string) {
    this.send('SELECT_PEN', { penId });
  }

  public sendAim(preview: AimPreview | null) {
    const now = performance.now();
    if (preview && now - this.lastAimSent < 50) return;
    this.lastAimSent = now;
    this.send('AIM_UPDATE', (preview ?? { active: false }) as unknown as Record<string, unknown>);
  }

  public activateShield() {
    this.send('ACTIVATE_SHIELD', {});
  }

  public sendFlick(
    dirX: number,
    dirZ: number,
    power: number,
    hitOffset: number,
    skill?: string | null
  ) {
    this.send('FLICK', { dirX, dirZ, power, hitOffset, skill: skill ?? null });
  }

  public sendEmote(text: string) {
    this.send('EMOTE', { text });
  }

  public requestRematch() {
    this.send('REMATCH', {});
  }

  public disconnect() {
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
    this.connectPromise = null;
  }
}
