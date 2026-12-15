// Venues: a venue owner (set up in the control panel) runs courts. Every court has a screen link
// (#court/<courtId>) that shows the live match in the broadcast look, or a QR code when the court is
// free. Scanning it opens #play/<courtId>: the players set up a session, and a referee (or one of the
// players) scores it on the usual referee screen. Court sessions are closed loop: they never show in
// spectator mode.
//   venues/{id}             name, city, sports flags, ownerUid/ownerEmail (control panel)
//   courts/{id}             venueId, courtName, sportType, order, archived
//   courtSessions/{id}      one booking on one court: players, teams, the game in play, finished games
//   courtKeys/{key}         referee QR key -> session id (exact lookup only, never listed)
import {
    addDoc, arrayUnion, collection, doc, getDoc, getDocs, limit, onSnapshot, orderBy, query, serverTimestamp, setDoc, updateDoc, where,
} from 'firebase/firestore';
import { signInAnonymously } from 'firebase/auth';
import { auth, db } from '../services/storage';
import type { ScoreState } from '../types';

export type VenueSport = 'padel' | 'futsal' | 'football';
export const VENUE_SPORTS: VenueSport[] = ['padel', 'futsal', 'football'];
export const SPORT_LABEL: Record<VenueSport, string> = { padel: 'Padel', futsal: 'Futsal', football: 'Football' };

export interface Venue {
    id: string;
    name: string;
    city?: string;
    location?: string;
    address?: string;
    logoUrl?: string;
    broadcastTheme?: string; // court screen look, e.g. 'turf'; defaults to Matchup
    /** Modules switched on in the control panel. Padel is on when nothing is set. */
    sports?: Partial<Record<VenueSport, boolean>>;
    ownerUid?: string;
    ownerEmail?: string;
    status?: 'ACTIVE' | 'INACTIVE';
}
export interface VenueCourt {
    id: string;
    venueId: string;
    courtName: string;
    /** Optional sponsor logo shown on the court screen in place of the court name. */
    logoUrl?: string;
    sportType?: string;
    order?: number;
    archived?: boolean;
    createdAt?: string;
}
export interface SessionPlayer {
    name: string;
    /** First 16 hex of SHA-256 of the lower-case email: groups a player's games without storing the address. */
    key?: string;
}
/** A team is two players (one each when there are fewer than four players). Indexes into `players`. */
export interface SessionTeam { name: string; players: number[] }
export interface SessionGame {
    t1: number; t2: number;
    /** Games won per set by each side, e.g. [6, 4] vs [3, 6]. */
    s1: number[]; s2: number[];
    winner: 1 | 2;
    startedAt: number; endedAt: number;
}
export interface CourtSession {
    id: string;
    venueId: string;
    courtId: string;
    courtName: string;
    sport: VenueSport;
    status: 'LIVE' | 'DONE';
    hostUid: string;
    hostName: string;
    /** Devices allowed to score: the host's, and every referee who scanned the QR. */
    scorers: string[];
    joinKey?: string;
    players: SessionPlayer[];
    /** Player keys of everyone who gave an email, for the leaderboard and their profile. */
    playerKeys: string[];
    goldenPoint: boolean;
    /** Games that win a set (default 6) and sets planned (default 3), chosen at setup. */
    gamesPerSet?: number;
    setsToPlay?: number;
    /** Booking length in minutes; 0 means open ended. */
    bookingMins: number;
    startedAt: number;
    endsAt: number | null;
    endedAt?: number;
    /** Every team made this session (append only, so finished games keep pointing at the right one). */
    teams: SessionTeam[];
    /** The teams in the current line-up (indexes into `teams`). */
    active?: number[];
    current: { t1: number; t2: number; score: ScoreState; startedAt: number } | null;
    games: SessionGame[];
    updatedAt: number;
    createdAt?: unknown;
}

const clean = <T,>(v: T): T => JSON.parse(JSON.stringify(v));
export const MIN_PLAYERS = 2, MAX_PLAYERS = 6;
export const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
/** A session nobody has touched for this long is treated as over (players walked off without ending it). */
export const STALE_MS = 30 * 60000;

export const isSessionActive = (s: CourtSession | null | undefined, now = Date.now()) =>
    // The booking time never ends a session (players finish their game, or play on): only the
    // referee ending it, or a court left untouched for STALE_MS, frees the court.
    !!s && s.status === 'LIVE' && now - (s.updatedAt || s.startedAt) < STALE_MS;

export const sportsOf = (v?: Venue | null): VenueSport[] => {
    const on = VENUE_SPORTS.filter(s => v?.sports?.[s]);
    return on.length ? on : ['padel'];
};

/** A court's sport. The control panel stores names like "Padel" or "Multipurpose": anything else counts as padel. */
export const courtSport = (c?: Pick<VenueCourt, 'sportType'> | null): VenueSport => {
    const t = String(c?.sportType || '').toLowerCase();
    return (VENUE_SPORTS as string[]).includes(t) ? t as VenueSport : 'padel';
};

export const playerKey = async (email: string) => {
    const e = email.trim().toLowerCase();
    if (!e) return '';
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(e));
    return Array.from(new Uint8Array(buf)).slice(0, 8).map(b => b.toString(16).padStart(2, '0')).join('');
};

const randomKey = (n = 20) => {
    const a = new Uint8Array(n);
    crypto.getRandomValues(a);
    return Array.from(a, b => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('');
};

/** Court links work without an account: sign in as a guest if nobody is signed in. */
export const ensureSignedIn = async () => {
    if (!auth) throw new Error('Not connected');
    if (!auth.currentUser) await signInAnonymously(auth);
    return auth.currentUser!.uid;
};

export const freshScore = (goldenPoint: boolean, rules?: { gamesPerSet?: number; setsToPlay?: number }): ScoreState => ({
    p1Points: '0', p2Points: '0', p1Games: 0, p2Games: 0, p1Sets: 0, p2Sets: 0,
    p1SetScores: [], p2SetScores: [], currentSet: 1, isTiebreak: false, history: [], goldenPoint,
    ...(rules?.gamesPerSet ? { gamesPerSet: rules.gamesPerSet } : {}),
    ...(rules?.setsToPlay ? { setsToPlay: rules.setsToPlay } : {}),
});

// ---------------------------------------------------------------- venue + courts

/** The venue this account owns (owner uid set in the control panel), or null. */
export const subscribeMyVenue = (uid: string, cb: (v: Venue | null) => void, onError?: (e: unknown) => void) =>
    onSnapshot(query(collection(db, 'venues'), where('ownerUid', '==', uid), limit(1)),
        snap => cb(snap.empty ? null : ({ id: snap.docs[0].id, ...snap.docs[0].data() } as Venue)),
        e => { console.warn('venue', e); onError?.(e); cb(null); });

export const getVenue = async (id: string) => {
    const d = await getDoc(doc(db, 'venues', id));
    return d.exists() ? ({ id: d.id, ...d.data() } as Venue) : null;
};

export const getCourt = async (id: string) => {
    const d = await getDoc(doc(db, 'courts', id));
    return d.exists() ? ({ id: d.id, ...d.data() } as VenueCourt) : null;
};

export const subscribeCourt = (id: string, cb: (c: VenueCourt | null) => void) =>
    onSnapshot(doc(db, 'courts', id), d => cb(d.exists() ? ({ id: d.id, ...d.data() } as VenueCourt) : null), () => cb(null));

const byOrder = (a: VenueCourt, b: VenueCourt) => (a.order ?? 999) - (b.order ?? 999) || a.courtName.localeCompare(b.courtName, undefined, { numeric: true });

export const subscribeCourts = (venueId: string, cb: (c: VenueCourt[]) => void) =>
    onSnapshot(query(collection(db, 'courts'), where('venueId', '==', venueId)),
        snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() } as VenueCourt)).filter(c => !c.archived).sort(byOrder)),
        () => cb([]));

const cleanName = (name: string) => name.replace(/\s+/g, ' ').trim().slice(0, 40);

export const addCourt = async (venueId: string, name: string, sportType: VenueSport, existing: VenueCourt[]) => {
    const courtName = cleanName(name);
    if (!courtName) throw new Error('Give the court a name.');
    if (existing.some(c => c.courtName.toLowerCase() === courtName.toLowerCase())) throw new Error(`There's already a court called ${courtName}.`);
    await addDoc(collection(db, 'courts'), {
        venueId, courtName, sportType, order: existing.length + 1, archived: false,
        qrToken: randomKey(16), adminQrToken: randomKey(16), createdAt: new Date().toISOString(),
    });
};

export const renameCourt = async (court: VenueCourt, name: string, existing: VenueCourt[]) => {
    const courtName = cleanName(name);
    if (!courtName) throw new Error('Give the court a name.');
    if (existing.some(c => c.id !== court.id && c.courtName.toLowerCase() === courtName.toLowerCase())) throw new Error(`There's already a court called ${courtName}.`);
    await updateDoc(doc(db, 'courts', court.id), { courtName, updatedAt: new Date().toISOString() });
};

/** Hidden, not deleted: its past games stay in the venue's stats. */
export const archiveCourt = (court: VenueCourt) => updateDoc(doc(db, 'courts', court.id), { archived: true, updatedAt: new Date().toISOString() });

// ---------------------------------------------------------------- sessions

/** What the court screen shows: the newest session on this court that's still going. */
export const subscribeCourtSession = (courtId: string, cb: (s: CourtSession | null) => void) =>
    onSnapshot(query(collection(db, 'courtSessions'), where('courtId', '==', courtId), where('status', '==', 'LIVE')),
        snap => {
            const rows = snap.docs.map(d => ({ id: d.id, ...d.data() } as CourtSession)).filter(s => isSessionActive(s));
            rows.sort((a, b) => b.startedAt - a.startedAt);
            cb(rows[0] || null);
        },
        e => { console.warn('court session', e); cb(null); });

export const subscribeSession = (id: string, cb: (s: CourtSession | null) => void, onError?: (e: unknown) => void) =>
    onSnapshot(doc(db, 'courtSessions', id), d => cb(d.exists() ? ({ id: d.id, ...d.data() } as CourtSession) : null), e => { onError?.(e); cb(null); });

/** Every session at a venue since a date (for the dashboard), newest first. */
export const subscribeVenueSessions = (venueId: string, since: number, cb: (s: CourtSession[]) => void, onError?: (e: unknown) => void) =>
    onSnapshot(query(collection(db, 'courtSessions'), where('venueId', '==', venueId), where('startedAt', '>=', since), orderBy('startedAt', 'desc')),
        snap => cb(snap.docs.map(d => ({ id: d.id, ...d.data() } as CourtSession))),
        e => { console.warn('venue sessions', e); onError?.(e); cb([]); });

export interface NewSession {
    court: VenueCourt;
    players: { name: string; email?: string }[];
    goldenPoint: boolean;
    bookingMins: number;
    gamesPerSet?: number;
    setsToPlay?: number;
}

/** Checks the player list; returns the first problem, or null. */
export const checkPlayers = (players: { name: string; email?: string }[]) => {
    const named = players.filter(p => p.name.trim());
    if (named.length < MIN_PLAYERS) return `Add at least ${MIN_PLAYERS} players.`;
    if (named.length > MAX_PLAYERS) return `Up to ${MAX_PLAYERS} players per booking.`;
    const names = named.map(p => p.name.trim().toLowerCase());
    const dupName = names.find((n, i) => names.indexOf(n) !== i);
    if (dupName) return `Two players are called "${named[names.indexOf(dupName)].name.trim()}". Add a surname or initial so the scoreboard can tell them apart.`;
    const bad = named.find(p => p.email?.trim() && !EMAIL.test(p.email.trim()));
    if (bad) return `${bad.name.trim()}'s email doesn't look right.`;
    const emails = named.map(p => p.email?.trim().toLowerCase()).filter(Boolean);
    if (new Set(emails).size !== emails.length) return 'The same email is used for two players.';
    return null;
};

export const createSession = async ({ court, players, goldenPoint, bookingMins, gamesPerSet = 6, setsToPlay = 3 }: NewSession) => {
    const problem = checkPlayers(players);
    if (problem) throw new Error(problem);
    const uid = await ensureSignedIn();
    const named = players.filter(p => p.name.trim());
    const list: SessionPlayer[] = await Promise.all(named.map(async p => {
        const key = p.email?.trim() ? await playerKey(p.email) : '';
        return key ? { name: cleanName(p.name), key } : { name: cleanName(p.name) };
    }));
    const now = Date.now();
    const ref = doc(collection(db, 'courtSessions'));
    const joinKey = randomKey();
    const session: Omit<CourtSession, 'id'> = {
        venueId: court.venueId, courtId: court.id, courtName: court.courtName, sport: courtSport(court),
        status: 'LIVE', hostUid: uid, hostName: list[0].name, scorers: [uid], players: list,
        playerKeys: list.map(p => p.key).filter(Boolean) as string[],
        goldenPoint, gamesPerSet, setsToPlay, bookingMins, startedAt: now, endsAt: bookingMins ? now + bookingMins * 60000 : null,
        teams: [], active: [], current: null, games: [], updatedAt: now,
    };
    // The key doc first: the session's rules don't need it, but the referee QR does.
    await setDoc(doc(db, 'courtKeys', joinKey), { sessionId: ref.id, venueId: court.venueId, hostUid: uid, createdAt: now });
    await setDoc(ref, { ...clean(session), createdAt: serverTimestamp() });
    try { localStorage.setItem(`mu-court-session-${court.id}`, JSON.stringify({ id: ref.id, key: joinKey })); } catch { /* private mode */ }
    return { id: ref.id, key: joinKey };
};

/** The session this phone started on a court, if it's still going. */
export const mySessionOn = (courtId: string): { id: string; key: string } | null => {
    try { return JSON.parse(localStorage.getItem(`mu-court-session-${courtId}`) || 'null'); } catch { return null; }
};
export const forgetSessionOn = (courtId: string) => { try { localStorage.removeItem(`mu-court-session-${courtId}`); } catch { /* private mode */ } };

/** A referee scanned the QR: add this device to the scorers. */
export const joinAsScorer = async (key: string) => {
    const uid = await ensureSignedIn();
    const k = await getDoc(doc(db, 'courtKeys', key));
    if (!k.exists()) throw new Error('This scoring link has expired. Ask the players to show the QR again.');
    const sessionId = k.data().sessionId as string;
    const s = await getDoc(doc(db, 'courtSessions', sessionId));
    if (!s.exists()) throw new Error('This session no longer exists.');
    const data = s.data() as CourtSession;
    if (data.status !== 'LIVE') throw new Error('This session has already ended.');
    if (!data.scorers?.includes(uid)) await updateDoc(s.ref, { scorers: arrayUnion(uid), joinKey: key });
    return sessionId;
};

export const saveSession = (id: string, patch: Partial<CourtSession>) =>
    updateDoc(doc(db, 'courtSessions', id), clean({ ...patch, updatedAt: Date.now() }) as any);

/** Live score only: small and frequent, so the court screen updates on every point. */
export const saveScore = (id: string, current: CourtSession['current']) =>
    updateDoc(doc(db, 'courtSessions', id), { current: clean(current), updatedAt: Date.now() });

export const endSession = (id: string) => saveSession(id, { status: 'DONE', endedAt: Date.now(), current: null });

/** Past sessions a player (by email) played at any venue, newest first. */
export const loadPlayerSessions = async (email: string): Promise<{ key: string; sessions: CourtSession[] } | null> => {
    const key = await playerKey(email);
    if (!key) return null;
    const snap = await getDocs(query(collection(db, 'courtSessions'), where('playerKeys', 'array-contains', key), orderBy('startedAt', 'desc'), limit(100)));
    return { key, sessions: snap.docs.map(d => ({ id: d.id, ...d.data() } as CourtSession)) };
};

// ---------------------------------------------------------------- teams + results

/** A player's short name: the first name, plus the surname's initial when two players share it. */
export const shortName = (s: Pick<CourtSession, 'players'>, i: number) => {
    const full = s.players[i]?.name.trim() || '?';
    const [first, ...rest] = full.split(/\s+/);
    const clash = s.players.some((p, j) => j !== i && p.name.trim().split(/\s+/)[0].toLowerCase() === first.toLowerCase());
    return clash ? (rest.length ? `${first} ${rest[rest.length - 1][0].toUpperCase()}.` : full) : first;
};

export const teamLabel = (s: Pick<CourtSession, 'players'>, t?: SessionTeam) =>
    t ? t.players.map(i => shortName(s, i)).join(' & ') : '';

/** The two sides as the broadcast and referee screens expect them. */
export const sideTeam = (s: CourtSession, i: number) => {
    const t = s.teams[i];
    const [a, b] = (t?.players || []).map(x => s.players[x]);
    return {
        id: `t${i}`, name: t?.name || `Team ${String.fromCharCode(65 + i)}`,
        player1: a ? { id: `p${t.players[0]}`, name: a.name } : undefined,
        player2: b ? { id: `p${t.players[1]}`, name: b.name } : undefined,
    } as any;
};

/** Winner of a finished score: more sets, then more games, then the referee's call. */
export const winnerOf = (score: ScoreState, call?: 1 | 2): 1 | 2 => {
    if (call) return call;
    if (score.p1Sets !== score.p2Sets) return score.p1Sets > score.p2Sets ? 1 : 2;
    const g1 = (score.p1SetScores || []).reduce((a, b) => a + b, 0) + (score.p1Games || 0);
    const g2 = (score.p2SetScores || []).reduce((a, b) => a + b, 0) + (score.p2Games || 0);
    return g1 >= g2 ? 1 : 2;
};

/** Set scores of a finished game, including the set in progress when the referee stopped. */
export const setScoresOf = (score: ScoreState): [number[], number[]] => {
    const a = [...(score.p1SetScores || [])], b = [...(score.p2SetScores || [])];
    if ((score.p1Games || 0) + (score.p2Games || 0) > 0 && !score._isSetCompleted) { a.push(score.p1Games || 0); b.push(score.p2Games || 0); }
    return [a, b];
};

// ---------------------------------------------------------------- stats

export interface CourtStats { sessions: number; games: number; minutes: number; players: number; lastPlayed?: number }
export const sessionMinutes = (s: CourtSession, now = Date.now()) => {
    const end = s.endedAt || (isSessionActive(s, now) ? now : (s.updatedAt || s.startedAt));
    return Math.max(0, Math.round((end - s.startedAt) / 60000));
};
export const statsOf = (sessions: CourtSession[], now = Date.now()): CourtStats => ({
    sessions: sessions.length,
    games: sessions.reduce((a, s) => a + (s.games?.length || 0), 0),
    minutes: sessions.reduce((a, s) => a + sessionMinutes(s, now), 0),
    players: sessions.reduce((a, s) => a + (s.players?.length || 0), 0),
    lastPlayed: sessions.reduce((a, s) => Math.max(a, s.updatedAt || s.startedAt), 0) || undefined,
});

export interface BoardRow { key: string; name: string; played: number; won: number; sessions: number; last: number }
/** Venue leaderboard: only players who gave an email (they have a key). */
export const leaderboard = (sessions: CourtSession[]): BoardRow[] => {
    const rows = new Map<string, BoardRow>();
    for (const s of sessions) {
        const seen = new Set<string>();
        for (const g of s.games || []) {
            for (const side of [1, 2] as const) {
                const team = s.teams[side === 1 ? g.t1 : g.t2];
                for (const i of team?.players || []) {
                    const p = s.players[i];
                    if (!p?.key) continue;
                    const r = rows.get(p.key) || { key: p.key, name: p.name, played: 0, won: 0, sessions: 0, last: 0 };
                    r.played++;
                    if (g.winner === side) r.won++;
                    if (!seen.has(p.key)) { r.sessions++; seen.add(p.key); }
                    if (g.endedAt > r.last) { r.last = g.endedAt; r.name = p.name; }
                    rows.set(p.key, r);
                }
            }
        }
    }
    return [...rows.values()].sort((a, b) => b.won - a.won || (b.won / b.played) - (a.won / a.played) || b.played - a.played);
};

export const fmtHours = (mins: number) => mins < 60 ? `${mins}m` : `${Math.floor(mins / 60)}h${mins % 60 ? ` ${mins % 60}m` : ''}`;
export const courtScreenUrl = (courtId: string) => `${window.location.origin}/#court/${courtId}`;
export const courtPlayUrl = (courtId: string) => `${window.location.origin}/#play/${courtId}`;
export const scorerUrl = (key: string) => `${window.location.origin}/#court-score/${key}`;
