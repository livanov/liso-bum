import { Peer, type DataConnection } from 'peerjs';

const ID_PREFIX = 'liso-bum-';
// No 0/O, 1/I/L: the code is read aloud and typed on another device.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
const CONNECT_TIMEOUT_MS = 40_000;
const RECONNECT_MS = 1000;
const RETRY_MS = 1500;
const WATCH_EVERY_MS = 250;
// Browsers hide local addresses behind temporary names that some routers fail to pass on; a new attempt gets new names.
const ATTEMPT_MS = 10_000;

// STUN only: PeerJS's default list has a relay, which would hide that the devices cannot reach each other.
const PEER_OPTIONS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };

export type LinkError = 'code-not-found' | 'no-direct-path' | 'pairing-unavailable';

export class LinkFailure {
  readonly reason: LinkError;
  /** For whoever has to find out why, without any addresses in it. */
  readonly detail: string;

  constructor(reason: LinkError, detail = '') {
    this.reason = reason;
    this.detail = detail;
  }
}

export interface Link {
  send(message: unknown): void;
  onMessage(handler: (message: unknown) => void): void;
  onClose(handler: () => void): void;
  /** How the devices reach each other: 'host' is the local network. */
  route(): Promise<string>;
  close(): void;
}

export const normalizeCode = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, CODE_LENGTH);

const randomCode = () =>
  Array.from(crypto.getRandomValues(new Uint8Array(CODE_LENGTH)), (n) => ALPHABET[n % ALPHABET.length]).join('');

const toLinkError = (error: { type: string }): LinkError =>
  error.type === 'peer-unavailable' ? 'code-not-found'
  : error.type === 'webrtc' || error.type === 'negotiation-failed' ? 'no-direct-path'
  : 'pairing-unavailable';

export function host(onCode: (code: string) => void): Promise<Link> {
  return new Promise((resolve, reject) => {
    const code = randomCode();
    const peer = new Peer(ID_PREFIX + code, PEER_OPTIONS);
    let taken = false;
    let listed = false;
    peer.on('open', () => {
      listed = true;
      onCode(code);
    });
    // Phones drop the pairing server while the player is in another app, sending the code to a friend.
    peer.on('disconnected', () => {
      setTimeout(() => { if (!taken && peer.disconnected && !peer.destroyed) peer.reconnect(); }, RECONNECT_MS);
    });
    // A phone that slept may still believe in a connection that the server has long forgotten.
    const relist = () => {
      if (taken || peer.destroyed) document.removeEventListener('visibilitychange', relist);
      else if (!document.hidden && listed && !peer.disconnected) peer.disconnect();
    };
    document.addEventListener('visibilitychange', relist);
    peer.on('error', (error) => {
      // The friend already has this code, so a listed room keeps it and only lists itself again.
      if (listed) return;
      peer.destroy();
      if (error.type === 'unavailable-id') host(onCode).then(resolve, reject);
      else reject(new LinkFailure(toLinkError(error), error.type));
    });
    peer.on('connection', (connection) => {
      if (taken) return connection.close();
      connection.on('open', () => {
        if (taken) return connection.close();
        taken = true;
        resolve(asLink(peer, connection));
      });
    });
  });
}

async function describe(pc: RTCPeerConnection): Promise<string> {
  const kinds: Record<string, Set<string>> = { 'local-candidate': new Set(), 'remote-candidate': new Set() };
  (await pc.getStats()).forEach((entry) => kinds[entry.type]?.add(entry.candidateType));
  const [here, there] = Object.values(kinds).map((k) => [...k].sort().join('+') || '-');
  return `${pc.iceConnectionState}, ${here} / ${there}`;
}

/** `onFound` is called once the room has answered, which leaves only the way between the two devices. */
export function join(code: string, onFound: () => void = () => {}): Promise<Link> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PEER_OPTIONS);
    let reachedServer = false;
    let found = false;
    let settled = false;
    let attempts = 0;
    let detail = '';
    let watching: ReturnType<typeof setInterval> | undefined;
    const settle = () => {
      settled = true;
      clearTimeout(timer);
      clearInterval(watching);
    };
    const fail = (reason: LinkError, why = `${attempts}x ${detail}`) => {
      if (settled) return;
      settle();
      peer.destroy();
      reject(new LinkFailure(reason, why));
    };
    const timer = setTimeout(() => {
      fail(!reachedServer ? 'pairing-unavailable' : found ? 'no-direct-path' : 'code-not-found');
    }, CONNECT_TIMEOUT_MS);

    const attempt = () => {
      if (settled || peer.disconnected) return;
      attempts++;
      const startedAt = performance.now();
      const connection = peer.connect(ID_PREFIX + code, { serialization: 'json', reliable: true });
      let over = false;
      const retry = () => {
        if (over || settled) return;
        over = true;
        clearInterval(watching);
        connection.close();
        setTimeout(attempt, RETRY_MS);
      };
      abandon = retry;
      connection.on('open', () => {
        if (settled || over) return;
        settle();
        resolve(asLink(peer, connection));
      });
      connection.on('error', retry);
      watching = setInterval(() => {
        const pc = connection.peerConnection;
        if (pc?.remoteDescription) {
          if (!found) onFound();
          found = true;
          void describe(pc).then((text) => { detail = text; });
        }
        if (performance.now() - startedAt > ATTEMPT_MS) retry();
      }, WATCH_EVERY_MS);
    };
    let abandon = () => {};
    peer.on('error', (error) => {
      const reason = toLinkError(error);
      if (reason === 'pairing-unavailable') fail(reason, error.type);
      else abandon();
    });
    peer.on('open', () => {
      reachedServer = true;
      attempt();
    });
  });
}

function asLink(peer: Peer, connection: DataConnection): Link {
  return {
    send: (message) => void connection.send(message),
    onMessage: (handler) => void connection.on('data', handler),
    onClose: (handler) => void connection.on('close', handler),
    route: async () => {
      const stats = await connection.peerConnection.getStats();
      const entries = new Map<string, any>();
      stats.forEach((entry) => entries.set(entry.id, entry));
      const pair = [...entries.values()].find((e) => e.type === 'candidate-pair' && e.nominated && e.state === 'succeeded');
      return entries.get(pair?.localCandidateId)?.candidateType ?? 'unknown';
    },
    close: () => peer.destroy(),
  };
}
