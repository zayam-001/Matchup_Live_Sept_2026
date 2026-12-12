// #court-score/<key>: the referee's phone (after scanning the players' QR), or the host's own phone.
// Before each game: make teams (pairs from 4 players, singles with 2 or 3) and pick who plays; with 5
// or 6 players the teams not on court wait their turn. The game itself is scored on the normal
// referee screen, and every point shows live on the court screen.
import React, { useEffect, useMemo, useState } from 'react';
import { Info, Loader2, Play, Shuffle, Square, Trophy, Users } from 'lucide-react';
import '../components/admin.css';
import './venue.css';
import { MatchScoringSystem } from '../components/MatchScoringSystem';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import { toast } from '../components/Toast';
import { Shell } from './CourtPlay';
import {
    endSession, freshScore, getVenue, isSessionActive, joinAsScorer, saveScore, saveSession, setScoresOf, sideTeam, subscribeSession, teamLabel, winnerOf,
    type CourtSession, type SessionGame, type SessionTeam, type Venue,
} from './venue';

const LETTERS = 'ABCDEF';
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
const useNow = () => { const [n, setN] = useState(Date.now()); useEffect(() => { const id = setInterval(() => setN(Date.now()), 1000); return () => clearInterval(id); }, []); return n; };

/** Players per team: pairs once there are four, otherwise singles. */
export const teamSize = (players: number) => players >= 4 ? 2 : 1;

/** Default line-up: players in the order they were entered (A = 1 & 2, B = 3 & 4, ...). Spares sit out. */
const defaultAssign = (n: number) => {
    const size = teamSize(n);
    const teams = Math.max(2, Math.floor(n / size));
    return Array.from({ length: n }, (_, i) => (Math.floor(i / size) < teams ? Math.floor(i / size) : -1));
};

/** Who plays next: winner stays on against the team that has waited longest; first game is A v B. */
const nextPairing = (s: CourtSession, active: number[]): [number, number] => {
    if (active.length < 2) return [active[0] ?? 0, active[1] ?? 1];
    const last = s.games[s.games.length - 1];
    if (!last || !active.includes(last.t1) || !active.includes(last.t2)) return [active[0], active[1]];
    if (active.length === 2) return [active[0], active[1]];
    const winner = last.winner === 1 ? last.t1 : last.t2;
    const lastPlayed = (t: number) => { for (let i = s.games.length - 1; i >= 0; i--) if (s.games[i].t1 === t || s.games[i].t2 === t) return i; return -1; };
    const challenger = active.filter(t => t !== winner).sort((a, b) => lastPlayed(a) - lastPlayed(b))[0];
    return [winner, challenger];
};

export const CourtScorer: React.FC<{ joinKey: string }> = ({ joinKey }) => {
    const [sessionId, setSessionId] = useState<string | null>(null);
    const [session, setSession] = useState<CourtSession | null | undefined>(undefined);
    const [venue, setVenue] = useState<Venue | null>(null);
    const [error, setError] = useState('');

    useEffect(() => {
        let live = true;
        joinAsScorer(joinKey).then(id => live && setSessionId(id)).catch(e => live && setError(e?.message || "Couldn't open this match. Check your connection and scan again."));
        return () => { live = false; };
    }, [joinKey]);
    useEffect(() => sessionId ? subscribeSession(sessionId, setSession, () => setError("You can't score this session.")) : undefined, [sessionId]);
    useEffect(() => { if (session?.venueId && !venue) getVenue(session.venueId).then(setVenue).catch(() => {}); }, [session?.venueId]); // eslint-disable-line react-hooks/exhaustive-deps

    if (error) return <Shell><div className="vq-card"><h2>Can't open scoring</h2><p>{error}</p></div></Shell>;
    if (!session) return <Shell><div className="vq-center"><Loader2 className="animate-spin" /><p>Opening the match…</p></div></Shell>;
    if (session.status !== 'LIVE' || !isSessionActive(session)) return <SessionOver s={session} venue={venue} />;
    if (session.current) return <Scoring s={session} />;
    return <Lineup s={session} venue={venue} />;
};

// ---------------------------------------------------------------- between games

const Lineup: React.FC<{ s: CourtSession; venue: Venue | null }> = ({ s, venue }) => {
    const now = useNow();
    const n = s.players.length;
    const size = teamSize(n);
    const active = (s.active || []).filter(i => s.teams[i]);
    const [editing, setEditing] = useState(active.length < 2);
    // Team letter per player while editing (-1 = sitting out).
    const [assign, setAssign] = useState<number[]>(() => {
        if (active.length < 2) return defaultAssign(n);
        const a = Array(n).fill(-1);
        active.forEach((t, li) => s.teams[t].players.forEach(p => { a[p] = li; }));
        return a;
    });
    const [pair, setPair] = useState<[number, number] | null>(null);
    const [busy, setBusy] = useState(false);
    const slots = Math.max(2, Math.floor(n / size));

    const draft = useMemo(() => Array.from({ length: slots }, (_, li) => assign.map((t, p) => (t === li ? p : -1)).filter(p => p >= 0)), [assign, slots]);
    const draftProblem = (() => {
        const full = draft.filter(t => t.length === size);
        if (draft.some(t => t.length > size)) return `Each team has ${size === 2 ? 'two players' : 'one player'}.`;
        if (full.length < 2) return `Make at least two teams of ${size === 2 ? 'two' : 'one'}.`;
        if (draft.some(t => t.length && t.length !== size)) return `Team ${LETTERS[draft.findIndex(t => t.length && t.length !== size)]} needs ${size === 2 ? 'a second player' : 'exactly one player'}.`;
        return null;
    })();

    const left = s.endsAt ? s.endsAt - now : null;
    const timeUp = left !== null && left <= 0;
    const last = s.games[s.games.length - 1];
    const lineup = editing ? null : active;
    const [d1, d2] = pair || (lineup ? nextPairing(s, lineup) : [0, 1]);

    /** Save the edited teams, reusing a team that already exists with the same players. */
    const saveTeams = async () => {
        if (draftProblem) return;
        const teams: SessionTeam[] = [...s.teams];
        const ids = draft.filter(t => t.length === size).map(players => {
            const key = [...players].sort().join(',');
            const found = teams.findIndex(t => [...t.players].sort().join(',') === key);
            if (found >= 0) return found;
            teams.push({ name: `Team ${LETTERS[teams.length % LETTERS.length]}`, players });
            return teams.length - 1;
        });
        setBusy(true);
        try { await saveSession(s.id, { teams, active: ids }); setEditing(false); setPair(null); }
        catch { toast.error("Couldn't save the teams", 'Check your connection and try again.'); }
        finally { setBusy(false); }
    };

    const startGame = async () => {
        if (!lineup || d1 === d2) return;
        setBusy(true);
        try { await saveScore(s.id, { t1: d1, t2: d2, score: freshScore(s.goldenPoint), startedAt: Date.now() }); }
        catch { toast.error("Couldn't start the game", 'Check your connection and try again.'); setBusy(false); }
    };

    const shuffle = () => {
        const order = [...Array(n).keys()].sort(() => Math.random() - 0.5);
        const a = Array(n).fill(-1);
        order.forEach((p, i) => { if (Math.floor(i / size) < slots) a[p] = Math.floor(i / size); });
        setAssign(a);
    };

    const end = async () => {
        if (!(await confirmDialog({ title: 'End this session?', body: 'The court screen goes back to the QR code. Finished games are saved.', confirmLabel: 'End session', danger: true }))) return;
        try { await endSession(s.id); } catch { toast.error("Couldn't end the session", 'Check your connection and try again.'); }
    };

    return (
        <Shell venue={venue} court={{ courtName: s.courtName } as any}>
            {left !== null && (
                <div className={`vq-timer ${timeUp ? 'is-up' : ''}`}>
                    <span>{timeUp ? 'Booking time is up' : 'Booking time left'}</span><span>{timeUp ? 'Play on, end the session when you finish' : mmss(left)}</span>
                </div>
            )}

            {last && (
                <div className="vq-result">
                    <b><Trophy size={14} style={{ display: 'inline', marginRight: 6 }} />Game {s.games.length}: {teamLabel(s, s.teams[last.winner === 1 ? last.t1 : last.t2])} won</b>
                    <span className="vp-muted">{last.s1.map((g, i) => `${g}-${last.s2[i] ?? 0}`).join(', ')}</span>
                </div>
            )}

            {editing ? (
                <section className="vq-card">
                    <div className="vp-court__head"><h2><Users size={16} style={{ display: 'inline', marginRight: 6 }} />Make teams</h2>
                        <button type="button" className="adm-btn adm-btn--ghost" onClick={shuffle}><Shuffle size={14} /> Shuffle</button></div>
                    {n > size * slots || n >= 5 ? <p>{size === 2 ? 'Two players per team.' : 'One player per team.'} Players not in a team sit out this game.</p> : null}
                    {s.players.map((p, i) => (
                        <div className="vq-team" key={i}>
                            <b>{p.name}</b>
                            <div className="vq-seg" role="group" aria-label={`${p.name}'s team`}>
                                {Array.from({ length: slots }, (_, li) => (
                                    <button type="button" key={li} className={assign[i] === li ? 'is-on' : ''} onClick={() => setAssign(a => a.map((t, j) => j === i ? li : t))}>{LETTERS[li]}</button>
                                ))}
                                {n > size * 2 && <button type="button" className={assign[i] === -1 ? 'is-on' : ''} onClick={() => setAssign(a => a.map((t, j) => j === i ? -1 : t))} title="Sits out">Out</button>}
                            </div>
                        </div>
                    ))}
                    {draftProblem && <p className="vq-err">{draftProblem}</p>}
                    <button type="button" className="adm-btn adm-btn--primary vq-cta" disabled={!!draftProblem || busy} onClick={saveTeams}>{busy ? <Loader2 size={16} className="animate-spin" /> : null} Save teams</button>
                    {active.length >= 2 && <button type="button" className="adm-btn adm-btn--ghost vq-cta" onClick={() => setEditing(false)}>Keep the current teams</button>}
                </section>
            ) : (
                <section className="vq-card">
                    <h2>Game {s.games.length + 1}</h2>
                    <div className="vq-vs">
                        <b>{teamLabel(s, s.teams[d1])}</b><em>vs</em><b>{teamLabel(s, s.teams[d2])}</b>
                    </div>
                    {lineup && lineup.length > 2 && (
                        <>
                            <p>{last ? 'Winners stay on against the team that waited longest. Tap to change:' : 'Pick who plays first:'}</p>
                            <div className="vq-chips">
                                {lineup.flatMap((a, i) => lineup.slice(i + 1).map(b => (
                                    <button type="button" key={`${a}-${b}`} className={`adm-chip ${(d1 === a && d2 === b) || (d1 === b && d2 === a) ? 'is-on' : ''}`} onClick={() => setPair([a, b])}>
                                        {s.teams[a].name.replace('Team ', '')} v {s.teams[b].name.replace('Team ', '')}
                                    </button>
                                )))}
                            </div>
                        </>
                    )}
                    {lineup && lineup.map(t => <p key={t}><b style={{ color: '#fff' }}>{s.teams[t].name}:</b> {s.teams[t].players.map(i => s.players[i].name).join(' & ')}</p>)}
                    <button type="button" className="adm-btn adm-btn--primary vq-cta" disabled={busy} onClick={startGame}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Play size={16} />} Start game {s.games.length + 1}</button>
                    <button type="button" className="adm-btn adm-btn--ghost vq-cta" onClick={() => setEditing(true)}><Users size={16} /> {last ? 'Make new teams' : 'Change teams'}</button>
                </section>
            )}

            <button type="button" className="adm-btn adm-btn--ghost vq-cta" onClick={end}><Square size={16} /> End session</button>
            <div className="vq-info"><Info size={16} /><span>Scores show live on the {s.courtName} screen. Stats are saved for players who gave an email.</span></div>
        </Shell>
    );
};

// ---------------------------------------------------------------- the game

const Scoring: React.FC<{ s: CourtSession }> = ({ s }) => {
    const cur = s.current!;
    const t1 = sideTeam(s, cur.t1), t2 = sideTeam(s, cur.t2);
    const label1 = teamLabel(s, s.teams[cur.t1]), label2 = teamLabel(s, s.teams[cur.t2]);
    const [failed, setFailed] = useState(false);

    const onUpdate = (score: any) => {
        saveScore(s.id, { ...cur, score }).then(() => failed && setFailed(false)).catch(() => {
            if (!failed) toast.warning('Score not saved yet', "We'll keep trying. Check the phone's connection.");
            setFailed(true);
        });
    };
    const onEnd = async (winner?: 1 | 2, _history?: unknown, extra?: any) => {
        const [a, b] = extra?.scores?.a ? [extra.scores.a as number[], extra.scores.b as number[]] : setScoresOf(cur.score);
        const game: SessionGame = { t1: cur.t1, t2: cur.t2, s1: a, s2: b, winner: winnerOf(cur.score, winner), startedAt: cur.startedAt, endedAt: Date.now() };
        await saveSession(s.id, { games: [...s.games, game], current: null });
    };
    const abandon = async () => {
        if (!(await confirmDialog({ title: 'Stop this game without a result?', body: "It won't count in anyone's stats.", confirmLabel: 'Stop game', danger: true }))) return;
        try { await saveScore(s.id, null); } catch { toast.error("Couldn't stop the game", 'Check your connection and try again.'); }
    };

    return (
        <div className="min-h-[100dvh] bg-[#0b0b0d] p-2 sm:p-4">
            <MatchScoringSystem
                key={`${s.id}-${s.games.length}`}
                score={cur.score}
                mode="quickplay"
                matchId={`${s.id}-${s.games.length + 1}`}
                matchType={`${s.courtName} · Game ${s.games.length + 1}`}
                team1Name={label1}
                team2Name={label2}
                team1={t1}
                team2={t2}
                onUpdateScore={onUpdate}
                onEndMatch={onEnd}
                onBack={abandon}
            />
        </div>
    );
};

// ---------------------------------------------------------------- after

const SessionOver: React.FC<{ s: CourtSession; venue: Venue | null }> = ({ s, venue }) => {
    const rows = s.teams.map((t, i) => ({ t, won: s.games.filter(g => (g.winner === 1 ? g.t1 : g.t2) === i).length, played: s.games.filter(g => g.t1 === i || g.t2 === i).length }))
        .filter(r => r.played).sort((a, b) => b.won - a.won);
    return (
        <Shell venue={venue} court={{ courtName: s.courtName } as any}>
            <div><h1>Session <span>over</span></h1><p>{s.games.length} game{s.games.length === 1 ? '' : 's'} played on {s.courtName}. Thanks for playing!</p></div>
            {rows.length > 0 && (
                <section className="vq-card">
                    {rows.map(r => <div className="vq-team" key={r.t.name + r.t.players.join()}><b>{teamLabel(s, r.t)}</b><span className="vp-muted">{r.won} of {r.played} won</span></div>)}
                </section>
            )}
            <div className="vq-info"><Info size={16} /><span>Players who gave an email can see these games in their Matchup profile by signing up with that email.</span></div>
            <a className="adm-btn adm-btn--primary vq-cta" href="#auth-player">Sign up to Matchup</a>
        </Shell>
    );
};

export default CourtScorer;
