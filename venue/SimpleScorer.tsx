// Court scorer for venue games: one big button per team, nothing else to learn. Built for a referee
// (or a player) who just wants to tap the team that won the point. Tournaments keep their own
// detailed referee screen (MatchScoringSystem); this one only adds points, undoes, resets and ends.
import React, { useEffect, useRef, useState } from 'react';
import { Check, Plus, RotateCcw, Trophy, Undo2, X } from 'lucide-react';
import type { ScoreState } from '../types';
import { addPoint, endSetEarly, getEffectiveEvents, startNewSet, undoLastEvent } from '../services/scoreEngine';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import { freshScore } from './venue';

const A = '#4D78FF', B = '#E65C31';

const useWakeLock = () => {
    useEffect(() => {
        let lock: any = null;
        const grab = () => { (navigator as any).wakeLock?.request('screen').then((l: any) => { lock = l; }).catch(() => {}); };
        grab();
        const onVis = () => { if (document.visibilityState === 'visible') grab(); };
        document.addEventListener('visibilitychange', onVis);
        return () => { document.removeEventListener('visibilitychange', onVis); lock?.release?.().catch?.(() => {}); };
    }, []);
};

/** Completed sets plus the set in progress, as [team A games, team B games]. */
const setsOf = (s: ScoreState) => {
    const rows = (s.p1SetScores || []).map((a, i) => [a, s.p2SetScores?.[i] ?? 0] as [number, number]);
    if (!s._isSetCompleted) rows.push([s.p1Games || 0, s.p2Games || 0]);
    return rows;
};

/** Serve order: the team and partner who served first, and which partner starts for each side. */
type Serve = { first: 1 | 2; a: 0 | 1; b: 0 | 1; skip?: boolean };
const readServe = (s?: ScoreState | null): Serve | null => ((s as any)?.serve as Serve) || null;

/** Who serves right now: teams swap every game; in a tie-break after the first point, then every two. */
const servingNow = (s: ScoreState, srv: Serve): { team: 1 | 2; player: 0 | 1 } | null => {
    if (srv.skip) return null;
    const done = (s.p1SetScores || []).reduce((x, y) => x + y, 0) + (s.p2SetScores || []).reduce((x, y) => x + y, 0);
    const games = done + (s._isSetCompleted ? 0 : (s.p1Games || 0) + (s.p2Games || 0));
    const tb = s.isTiebreak || s._isSuperTiebreak;
    const tbPts = tb ? (parseInt(s.p1Points) || 0) + (parseInt(s.p2Points) || 0) : 0;
    const turn = games + Math.floor((tbPts + 1) / 2);
    const team: 1 | 2 = turn % 2 === 0 ? srv.first : (srv.first === 1 ? 2 : 1);
    const served = team === srv.first ? Math.floor(turn / 2) : Math.floor((turn - 1) / 2); // times this team served before
    const start = team === 1 ? srv.a : srv.b;
    return { team, player: ((start + served) % 2) as 0 | 1 };
};
const serverName = (s: ScoreState, srv: Serve, a: string[], b: string[]) => {
    const now = servingNow(s, srv);
    if (!now) return null;
    const list = now.team === 1 ? a : b;
    return list[now.player] || list[0] || null;
};

export interface SimpleScorerProps {
    title: string;
    nameA: string;
    nameB: string;
    /** Each side's players (one for singles, two for doubles); points are credited to the player tapped. */
    playersA: string[];
    playersB: string[];
    score: ScoreState;
    goldenPoint: boolean;
    onChange: (score: ScoreState) => void;
    /** The game is over: winner (1 = team A) and the final score. */
    onFinish: (winner: 1 | 2, score: ScoreState) => Promise<void> | void;
    /** Leave the game without a result. */
    onStop: () => void;
    /** Games that win a set (6) and sets planned (3). */
    gamesPerSet?: number;
    setsToPlay?: number;
    /** Label for the top-left button ("Stop" by default). */
    stopLabel?: string;
}

export const SimpleScorer: React.FC<SimpleScorerProps> = ({ title, nameA, nameB, playersA, playersB, score: remote, goldenPoint, onChange, onFinish, onStop, stopLabel = 'Stop', gamesPerSet = 6, setsToPlay = 3 }) => {
    const rules = { gamesPerSet, setsToPlay };
    useWakeLock();
    const [score, setScore] = useState<ScoreState>(() => ({ ...freshScore(goldenPoint, rules), ...remote, goldenPoint, ...rules }));
    // Serve: who served the first game (team + player) and which partner starts for the other team.
    // Kept on the score so a second device and the court screen see the same thing.
    const [serve, setServe] = useState<Serve | null>(() => readServe(remote));
    const [ending, setEnding] = useState(false);
    const [saving, setSaving] = useState(false);
    const lastTap = useRef(0);
    const lastLocal = useRef(0);

    // Another device scoring the same game: take its score when this phone has been idle for a moment.
    useEffect(() => {
        if (Date.now() - lastLocal.current < 2500) return;
        if ((remote?.history?.length || 0) !== (score.history?.length || 0)) setScore({ ...freshScore(goldenPoint, rules), ...remote, goldenPoint, ...rules });
        const rs = readServe(remote);
        if (rs && JSON.stringify(rs) !== JSON.stringify(serve)) setServe(rs);
    }, [remote]);

    const commit = (next: ScoreState, srv: Serve | null = serve) => {
        lastLocal.current = Date.now();
        const s = { ...next, goldenPoint, ...rules, ...(srv ? { serve: srv, server: serverName(next, srv, playersA, playersB) } : {}) } as ScoreState;
        setScore(s);
        onChange(s);
    };

    const tiebreak = score.isTiebreak || !!score._isSuperTiebreak;
    const setDone = !!score._isSetCompleted;
    const deuce = !tiebreak && score.p1Points === '40' && score.p2Points === '40';

    const point = (team: 1 | 2, player: 1 | 2 = 1) => {
        const now = Date.now();
        if (now - lastTap.current < 350 || setDone) return; // ignore a double tap
        lastTap.current = now;
        navigator.vibrate?.(25);
        // Golden point: at 40-40 the next point wins the game (two engine points, undone together).
        commit(deuce && goldenPoint ? addPoint(addPoint(score, team, player, 'GP'), team, player, 'GP') : addPoint(score, team, player));
    };

    const undo = () => {
        const events = getEffectiveEvents(score.history || []);
        if (!events.length) return;
        navigator.vibrate?.(15);
        const last = events[events.length - 1];
        commit(last.endsWith('|GP') ? undoLastEvent(undoLastEvent(score)) : undoLastEvent(score));
    };

    const reset = async () => {
        if (!(await confirmDialog({ title: 'Reset this game to 0-0?', body: 'Every point in this game is cleared.', confirmLabel: 'Reset to 0-0', danger: true }))) return;
        commit(freshScore(goldenPoint, rules));
    };

    // End the set at its current games and start the next one (e.g. playing short sets).
    const newSet = async () => {
        const [g1, g2] = [score.p1Games || 0, score.p2Games || 0];
        if (!(await confirmDialog({ title: `Start set ${(score.p1SetScores?.length || 0) + 2}?`, body: `Set ${(score.p1SetScores?.length || 0) + 1} ends at ${g1}-${g2}${g1 === g2 ? ' (a draw, no one wins it)' : `, won by ${g1 > g2 ? nameA : nameB}`}.`, confirmLabel: 'Start new set' }))) return;
        commit(startNewSet(endSetEarly(score), 'normal'));
    };

    const finish = async (winner: 1 | 2) => {
        setSaving(true);
        try { await onFinish(winner, score); } finally { setSaving(false); setEnding(false); }
    };

    const sets = setsOf(score);
    const setsWon = [score.p1Sets || 0, score.p2Sets || 0];
    const games = [score.p1Games || 0, score.p2Games || 0];
    const leader: 1 | 2 | null = setsWon[0] !== setsWon[1] ? (setsWon[0] > setsWon[1] ? 1 : 2)
        : games[0] !== games[1] ? (games[0] > games[1] ? 1 : 2) : null;
    const hasPoints = (getEffectiveEvents(score.history || []).length) > 0;
    const setWinner: 1 | 2 | null = setDone ? ((score.p1SetScores?.at(-1) ?? 0) > (score.p2SetScores?.at(-1) ?? 0) ? 1 : 2) : null;
    const pts = (p: string) => (p === 'AD' ? 'AD' : p || '0');

    const serving = serve ? servingNow(score, serve) : null;
    const pickServer = (team: 1 | 2, idx: 0 | 1) => {
        const srv: Serve = { first: team, a: team === 1 ? idx : 0, b: team === 2 ? idx : 0 };
        setServe(srv);
        commit(score, srv);
    };
    // Wrong partner serving? Tap the badge to swap who serves for that team from now on.
    const swapServer = (team: 1 | 2) => {
        if (!serve) return;
        const srv = { ...serve, [team === 1 ? 'a' : 'b']: (team === 1 ? serve.a : serve.b) ? 0 : 1 } as Serve;
        setServe(srv);
        commit(score, srv);
    };

    const side = (team: 1 | 2) => {
        const c = team === 1 ? A : B;
        const name = team === 1 ? nameA : nameB;
        const players = team === 1 ? playersA : playersB;
        const p = team === 1 ? score.p1Points : score.p2Points;
        const serves = serving?.team === team;
        const Stat = ({ k, v }: { k: string; v: number }) => (
            <span className="inline-flex flex-col items-center leading-none rounded-lg bg-black/30 px-2.5 py-1.5 min-w-[52px]">
                <span className="text-[10px] font-bold tracking-[0.14em] text-white/55">{k}</span>
                <span className="text-[22px] font-black tabular-nums mt-0.5">{v}</span>
            </span>
        );
        return (
            <div className="relative flex-1 min-h-0 w-full flex flex-col rounded-[22px] p-2.5 gap-2"
                style={{ background: `linear-gradient(180deg, ${c}2b, ${c}12)`, border: `2px solid ${serves ? c : c + '66'}` }}>
                <div className="flex items-start justify-between gap-2">
                    <div className="flex gap-1.5"><Stat k="SETS" v={team === 1 ? setsWon[0] : setsWon[1]} /><Stat k="GAMES" v={team === 1 ? games[0] : games[1]} /></div>
                    {serves && serving && (
                        <button type="button" onClick={() => swapServer(team)} className="inline-flex items-center gap-1.5 rounded-full px-3 py-2 text-[13px] font-extrabold uppercase tracking-wide" style={{ background: '#FFC24D', color: '#1a1300' }}>
                            <span className="w-2.5 h-2.5 rounded-full bg-[#1a1300]" /> Serving: {players[serving.player] || players[0]}
                        </button>
                    )}
                </div>
                <div className="flex-1 min-h-0 flex flex-col items-center justify-center">
                    <span className="relative z-10 max-w-full truncate text-[clamp(13px,3.8vw,18px)] font-extrabold uppercase tracking-wide text-white/75 text-center leading-normal px-2">{name}</span>
                    <span className="font-black tabular-nums leading-[0.85] text-white text-[clamp(96px,32vw,190px)]">{pts(p)}</span>
                </div>
                <div className={`grid gap-2 ${players.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                    {players.map((pl, i) => (
                        <button key={i} type="button" disabled={setDone} onClick={() => point(team, (i + 1) as 1 | 2)}
                            className="min-h-[52px] rounded-xl px-2 py-1.5 flex flex-col items-center justify-center text-white active:scale-[0.97] transition-transform disabled:opacity-50 select-none"
                            style={{ background: c, touchAction: 'manipulation' }}>
                            <span className="inline-flex items-center gap-1 text-[15px] font-extrabold uppercase leading-tight"><Plus size={16} strokeWidth={3} /> Point</span>
                            <span className="text-[13px] font-bold opacity-90 truncate max-w-full leading-tight">{pl}</span>
                        </button>
                    ))}
                </div>
            </div>
        );
    };

    return (
        <div className="fixed inset-0 z-[60] flex flex-col gap-2.5 p-2.5 bg-[#0b0b0d] text-white overflow-hidden" style={{ height: '100dvh', paddingTop: 'max(10px, env(safe-area-inset-top))', paddingBottom: 'max(10px, env(safe-area-inset-bottom))', touchAction: 'manipulation' }}>
            {/* Top: what this is, and how to get out */}
            <div className="shrink-0 flex items-center justify-between gap-2">
                <button type="button" onClick={onStop} className="h-10 px-3 rounded-lg bg-white/[0.06] border border-white/10 inline-flex items-center gap-1.5 text-[14px] font-bold">
                    <X size={17} /> {stopLabel}
                </button>
                <div className="text-center min-w-0">
                    <div className="text-[13px] font-bold uppercase tracking-[0.14em] text-white/50 truncate">{title}</div>
                    <div className="text-[13px] font-semibold text-white/70">{goldenPoint ? 'Golden point' : 'Advantage'} scoring</div>
                </div>
                <button type="button" onClick={reset} disabled={!hasPoints} className="h-10 px-3 rounded-lg bg-white/[0.06] border border-white/10 inline-flex items-center gap-1.5 text-[14px] font-bold disabled:opacity-35">
                    <RotateCcw size={16} /> Reset
                </button>
            </div>

            {side(1)}

            {/* Middle: which set, its game score, and starting the next set */}
            <div className="shrink-0 rounded-2xl bg-white/[0.04] border border-white/10 pl-4 pr-1.5 py-1.5 min-h-[50px] flex items-center justify-between gap-3">
                <div className="min-w-0 leading-tight">
                    <div className="text-[15px] font-extrabold tabular-nums">{tiebreak ? 'Tie-break' : `Set ${sets.length || 1} of ${Math.max(setsToPlay, sets.length || 1)}`} <span className="text-white/60 font-bold">· games {games[0]}-{games[1]}</span></div>
                    {deuce
                        ? <div className="text-[12px] font-extrabold uppercase tracking-wide text-[#FFC24D]">{goldenPoint ? 'Golden point: next point wins' : 'Deuce'}</div>
                        : <div className="text-[12px] font-semibold text-white/45 truncate">{sets.length > 1 ? `Earlier sets: ${sets.slice(0, -1).map(([a, b]) => `${a}-${b}`).join('  ')}` : `First to ${gamesPerSet} games wins the set`}</div>}
                </div>
                <button type="button" onClick={newSet} disabled={setDone || games[0] + games[1] === 0}
                    className="shrink-0 h-10 px-3.5 rounded-xl bg-white/[0.08] border border-white/15 inline-flex items-center gap-1.5 text-[14px] font-extrabold disabled:opacity-30">
                    <Plus size={16} strokeWidth={3} /> New set
                </button>
            </div>

            {side(2)}

            {/* Bottom: undo is the one you need most after points */}
            <div className="shrink-0 grid grid-cols-2 gap-2.5">
                <button type="button" onClick={undo} disabled={!hasPoints} className="h-12 rounded-xl bg-white/[0.08] border border-white/15 inline-flex items-center justify-center gap-2 text-[15px] font-extrabold disabled:opacity-35">
                    <Undo2 size={19} strokeWidth={2.6} /> Undo point
                </button>
                <button type="button" onClick={() => setEnding(true)} className="h-12 rounded-xl bg-[#22C55E] text-[#06240f] inline-flex items-center justify-center gap-2 text-[15px] font-extrabold">
                    <Check size={19} strokeWidth={3} /> End game
                </button>
            </div>

            {/* First thing: who serves */}
            {!serve && !hasPoints && (
                <Sheet>
                    <h2 className="text-[24px] font-extrabold text-center">Who serves first?</h2>
                    <p className="text-center text-white/60 mt-1 text-[15px]">Tap the player. Serve then moves on by itself every game.</p>
                    <div className="grid gap-2.5 mt-4">
                        {([[1, playersA], [2, playersB]] as const).map(([team, list]) => (
                            <div key={team} className={`grid gap-2.5 ${list.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                                {list.map((pl, i) => (
                                    <button key={i} type="button" onClick={() => pickServer(team, i as 0 | 1)}
                                        className="min-h-[60px] rounded-2xl px-3 text-[18px] font-extrabold text-white truncate" style={{ background: team === 1 ? A : B }}>{pl}</button>
                                ))}
                            </div>
                        ))}
                        <button type="button" onClick={() => setServe({ first: 1, a: 0, b: 0, skip: true })} className="h-12 text-[15px] font-bold text-white/55">Skip</button>
                    </div>
                </Sheet>
            )}

            {/* A set was won: finish the game, or play on */}
            {setDone && !ending && (
                <Sheet>
                    <Trophy size={40} className="mx-auto text-[#FFC24D]" />
                    <h2 className="text-[24px] font-extrabold text-center mt-2 leading-tight">{setWinner === 1 ? nameA : nameB}<br />win the set</h2>
                    <p className="text-center text-[34px] font-black tabular-nums mt-1">{score.p1SetScores?.at(-1)} - {score.p2SetScores?.at(-1)}</p>
                    <div className="grid gap-2.5 mt-4">
                        {(score.p1SetScores?.length || 0) >= setsToPlay ? (
                            <>
                                <BigBtn primary onClick={() => finish(leader || setWinner!)} disabled={saving}><Check size={22} strokeWidth={3} /> Finish game</BigBtn>
                                <BigBtn onClick={() => commit(startNewSet(score, 'normal'))}><Plus size={22} /> Play another set</BigBtn>
                            </>
                        ) : (
                            <>
                                <BigBtn primary onClick={() => commit(startNewSet(score, 'normal'))}><Plus size={22} /> Start set {(score.p1SetScores?.length || 0) + 1} of {setsToPlay}</BigBtn>
                                <BigBtn onClick={() => finish(leader || setWinner!)} disabled={saving}><Check size={22} strokeWidth={3} /> Finish game now</BigBtn>
                            </>
                        )}
                        <BigBtn onClick={undo}><Undo2 size={22} /> Undo last point</BigBtn>
                    </div>
                </Sheet>
            )}

            {/* Ending early: who won? */}
            {ending && (
                <Sheet>
                    <h2 className="text-[24px] font-extrabold text-center">Who won this game?</h2>
                    <p className="text-center text-white/60 mt-1 text-[15px]">Games {games[0]}-{games[1]}{sets.length > 1 ? ` · Sets ${setsWon[0]}-${setsWon[1]}` : ''}</p>
                    <div className="grid gap-2.5 mt-4">
                        {([1, 2] as const).map(t => (
                            <button key={t} type="button" disabled={saving} onClick={() => finish(t)}
                                className="min-h-[64px] rounded-2xl px-4 text-[19px] font-extrabold text-white flex items-center justify-between gap-3"
                                style={{ background: t === 1 ? A : B }}>
                                <span className="text-left leading-tight">{t === 1 ? nameA : nameB}</span>
                                {leader === t && <span className="text-[12px] uppercase tracking-wider bg-black/25 rounded-full px-2.5 py-1 shrink-0">Leading</span>}
                            </button>
                        ))}
                        <BigBtn onClick={() => setEnding(false)}>Keep playing</BigBtn>
                    </div>
                </Sheet>
            )}
        </div>
    );
};

const Sheet: React.FC<{ children: React.ReactNode }> = ({ children }) => (
    <div className="fixed inset-0 z-[70] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3">
        <div className="w-full max-w-md rounded-3xl bg-[#17171b] border border-white/10 p-5 pb-6">{children}</div>
    </div>
);

const BigBtn: React.FC<{ onClick: () => void; children: React.ReactNode; primary?: boolean; disabled?: boolean }> = ({ onClick, children, primary, disabled }) => (
    <button type="button" onClick={onClick} disabled={disabled}
        className={`h-16 rounded-2xl inline-flex items-center justify-center gap-2.5 text-[18px] font-extrabold disabled:opacity-50 ${primary ? 'bg-[#22C55E] text-[#06240f]' : 'bg-white/[0.08] border border-white/15 text-white'}`}>
        {children}
    </button>
);

export default SimpleScorer;
