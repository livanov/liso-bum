import { Peer, type DataConnection } from 'peerjs';

const ID_PREFIX = 'liso-bum-';
// No 0/O, 1/I/L: the code is read aloud and typed on another device.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_LENGTH = 4;
const CONNECT_TIMEOUT_MS = 25_000;
const RECONNECT_MS = 1000;
const RETRY_MS = 1500;

// STUN only: PeerJS's default list has a relay, which would hide that the devices cannot reach each other.
const PEER_OPTIONS = { config: { iceServers: [{ urls: 'stun:stun.l.google.com:19302' }] } };

export type LinkError = 'code-not-found' | 'no-direct-path' | 'pairing-unavailable';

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
      else reject(toLinkError(error));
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

export function join(code: string): Promise<Link> {
  return new Promise((resolve, reject) => {
    const peer = new Peer(PEER_OPTIONS);
    let reachedServer = false;
    let settled = false;
    const fail = (error: LinkError) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      peer.destroy();
      reject(error);
    };
    let problem: LinkError = 'no-direct-path';
    const timer = setTimeout(() => fail(reachedServer ? problem : 'pairing-unavailable'), CONNECT_TIMEOUT_MS);
    const retry = (reason: LinkError) => {
      problem = reason;
      setTimeout(() => { if (!settled && !peer.disconnected) attempt(); }, RETRY_MS);
    };
    peer.on('error', (error) => {
      const reason = toLinkError(error);
      if (reason === 'code-not-found') retry(reason);
      else fail(reason);
    });
    const attempt = () => {
      const connection = peer.connect(ID_PREFIX + code, { serialization: 'json', reliable: true });
      connection.on('open', () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(asLink(peer, connection));
      });
      connection.on('error', () => retry('no-direct-path'));
    };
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
