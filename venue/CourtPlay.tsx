// #play/<courtId>: opened by scanning the court screen's QR. One player adds everyone (2 to 6, emails
// optional), the booking length and the deuce rule, then gets a QR for the referee, or scores on
// their own phone. No account needed.
import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { AlertTriangle, Info, Loader2, Play, Plus, Smartphone, X } from 'lucide-react';
import '../components/admin.css';
import './venue.css';
import { Logo } from '../components/ui/Logo';
import { auth } from '../services/storage';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import { toast } from '../components/Toast';
import {
    MAX_PLAYERS, MIN_PLAYERS, checkPlayers, createSession, endSession, forgetSessionOn, getVenue, isSessionActive, mySessionOn, scorerUrl,
    subscribeCourt, subscribeCourtSession, type CourtSession, type Venue, type VenueCourt,
} from './venue';

const BOOKINGS = [{ mins: 60, label: '1 hour' }, { mins: 90, label: '1.5 hours' }, { mins: 120, label: '2 hours' }, { mins: 0, label: 'No limit' }];
const ago = (ms: number) => { const m = Math.round((Date.now() - ms) / 60000); return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : `${Math.floor(m / 60)} h ago`; };

export const Shell: React.FC<{ venue?: Venue | null; court?: VenueCourt | null; children: React.ReactNode }> = ({ venue, court, children }) => (
    <div className="adm vq">
        <div className="vq__wrap">
            <div className="vq__brand">
                <Logo size={36} variant="white" />
                <div>Matchup<small>{[court?.courtName, venue?.name].filter(Boolean).join(' · ') || 'Quick Play'}</small></div>
            </div>
            {children}
        </div>
    </div>
);

export const CourtPlay: React.FC<{ courtId: string }> = ({ courtId }) => {
    const [court, setCourt] = useState<VenueCourt | null | undefined>(undefined);
    const [venue, setVenue] = useState<Venue | null>(null);
    const [onCourt, setOnCourt] = useState<CourtSession | null>(null);
    const [mine, setMine] = useState(() => mySessionOn(courtId));
    const [override, setOverride] = useState(false);

    const me = auth?.currentUser && !auth.currentUser.isAnonymous ? auth.currentUser : null;
    const [players, setPlayers] = useState(() => [
        { name: me?.displayName || '', email: me?.email || '' }, { name: '', email: '' }, { name: '', email: '' }, { name: '', email: '' },
    ]);
    const [bookingMins, setBookingMins] = useState(60);
    const [goldenPoint, setGoldenPoint] = useState(true);
    const [gamesPerSet, setGamesPerSet] = useState(6);
    const [setsToPlay, setSetsToPlay] = useState(3);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState('');

    useEffect(() => subscribeCourt(courtId, setCourt), [courtId]);
    useEffect(() => { if (court?.venueId) getVenue(court.venueId).then(setVenue).catch(() => {}); }, [court?.venueId]);
    useEffect(() => subscribeCourtSession(courtId, setOnCourt), [courtId]);

    // This phone's own session is still the one on court: show its QR instead of the form.
    const myLive = mine && onCourt?.id === mine.id && isSessionActive(onCourt) ? onCourt : null;
    const someoneElse = onCourt && onCourt.id !== mine?.id && isSessionActive(onCourt) ? onCourt : null;
    const filled = players.filter(p => p.name.trim()).length;
    const problem = useMemo(() => checkPlayers(players), [players]);

    if (court === undefined) return <Shell><div className="vq-center"><Loader2 className="animate-spin" /></div></Shell>;
    if (!court || court.archived) return <Shell><div className="vq-card"><h2>This court link isn't active</h2><p>Ask the venue staff for help.</p></div></Shell>;
    if (venue && venue.status === 'INACTIVE') return <Shell venue={venue} court={court}><div className="vq-card"><h2>Quick Play is off at this venue</h2><p>Ask the venue staff for help.</p></div></Shell>;

    if (myLive && mine) return <RefereeHandoff session={myLive} joinKey={mine.key} venue={venue} court={court} onEnded={() => { forgetSessionOn(courtId); setMine(null); }} />;

    const set = (i: number, k: 'name' | 'email', v: string) => setPlayers(ps => ps.map((p, j) => j === i ? { ...p, [k]: v } : p));
    const start = async () => {
        setError('');
        if (problem) { setError(problem); return; }
        setBusy(true);
        try {
            const res = await createSession({ court, players, goldenPoint, bookingMins, gamesPerSet, setsToPlay });
            setMine(res);
        } catch (e: any) {
            setError(e?.code === 'permission-denied' ? "Couldn't start: this court isn't set up for Quick Play yet. Ask the venue staff." : e?.message || "Couldn't start the session. Check your connection and try again.");
        } finally { setBusy(false); }
    };

    return (
        <Shell venue={venue} court={court}>
            <div>
                <h1>Start a game on <span>{court.courtName}</span></h1>
                <p>Add everyone who's playing. The score shows live on the court screen.</p>
            </div>

            {someoneElse && !override && (
                <div className="vq-warn">
                    <AlertTriangle size={18} />
                    <div>
                        <b>{court.courtName} already has a game going</b>, started by {someoneElse.hostName} {ago(someoneElse.startedAt)}.
                        If that booking is over, you can start yours: it takes over the court screen.
                        <div style={{ marginTop: 10 }}><button type="button" className="adm-btn adm-btn--ghost" onClick={() => setOverride(true)}>Start ours anyway</button></div>
                    </div>
                </div>
            )}

            {(!someoneElse || override) && (
                <>
                    <section className="vq-card">
                        <h2>Players ({filled}/{MAX_PLAYERS})</h2>
                        {players.map((p, i) => (
                            <div className="vq-row" key={i}>
                                <input className="adm-input" placeholder={i === 0 ? 'Your name' : `Player ${i + 1} name`} value={p.name} maxLength={40} autoComplete="off" onChange={e => set(i, 'name', e.target.value)} aria-label={`Player ${i + 1} name`} />
                                <input className="adm-input vq-email" type="email" inputMode="email" placeholder="Email (optional)" value={p.email} autoComplete="off" onChange={e => set(i, 'email', e.target.value)} aria-label={`Player ${i + 1} email`} />
                                <button type="button" className="vq-x" disabled={players.length <= MIN_PLAYERS} onClick={() => setPlayers(ps => ps.filter((_, j) => j !== i))} aria-label={`Remove player ${i + 1}`}><X size={16} /></button>
                            </div>
                        ))}
                        {players.length < MAX_PLAYERS && (
                            <button type="button" className="adm-btn adm-btn--ghost" onClick={() => setPlayers(ps => [...ps, { name: '', email: '' }])}><Plus size={16} /> Add player</button>
                        )}
                        <div className="vq-info">
                            <Info size={16} />
                            <span>Add an email to keep your stats and appear on this venue's leaderboard. Players without an email still play and count towards the court's stats, but don't get personal stats. 4 play at a time; with 5 or 6 the referee rotates teams between games.</span>
                        </div>
                    </section>

                    <section className="vq-card">
                        <h2>Booking length</h2>
                        <div className="vq-chips">
                            {BOOKINGS.map(b => <button type="button" key={b.mins} className={`adm-chip ${bookingMins === b.mins ? 'is-on' : ''}`} onClick={() => setBookingMins(b.mins)}>{b.label}</button>)}
                        </div>
                        <p>Play as many games as you like in that time.</p>
                        <h2>At deuce (40-40)</h2>
                        <div className="vq-chips">
                            <button type="button" className={`adm-chip ${goldenPoint ? 'is-on' : ''}`} onClick={() => setGoldenPoint(true)}>Golden point</button>
                            <button type="button" className={`adm-chip ${!goldenPoint ? 'is-on' : ''}`} onClick={() => setGoldenPoint(false)}>Advantage</button>
                        </div>
                        <h2>A set is won at</h2>
                        <div className="vq-chips">
                            {[4, 6, 9].map(n => <button type="button" key={n} className={`adm-chip ${gamesPerSet === n ? 'is-on' : ''}`} onClick={() => setGamesPerSet(n)}>{n} games</button>)}
                            <Stepper value={gamesPerSet} min={1} max={12} onChange={setGamesPerSet} label="Games to win a set" />
                        </div>
                        <h2>Sets to play</h2>
                        <div className="vq-chips">
                            {[1, 3, 5].map(n => <button type="button" key={n} className={`adm-chip ${setsToPlay === n ? 'is-on' : ''}`} onClick={() => setSetsToPlay(n)}>{n} set{n === 1 ? '' : 's'}</button>)}
                            <Stepper value={setsToPlay} min={1} max={9} onChange={setSetsToPlay} label="Sets to play" />
                        </div>
                        <p>Tie-break at {gamesPerSet}-{gamesPerSet}. You can always play more sets or finish early on the scorer.</p>
                    </section>

                    {error && <p className="vq-err" role="alert">{error}</p>}
                    <button type="button" className="adm-btn adm-btn--primary vq-cta" disabled={busy} onClick={start}>
                        {busy ? <Loader2 size={18} className="animate-spin" /> : <Play size={18} />} Start session
                    </button>
                </>
            )}
        </Shell>
    );
};

/** After setup: the QR the referee scans, or score it on this phone. */
const RefereeHandoff: React.FC<{ session: CourtSession; joinKey: string; venue: Venue | null; court: VenueCourt; onEnded: () => void }> = ({ session, joinKey, venue, court, onEnded }) => {
    const [ending, setEnding] = useState(false);
    const url = scorerUrl(joinKey);
    const end = async () => {
        if (!(await confirmDialog({ title: 'End this session?', body: 'The court screen goes back to the QR code. Finished games are saved.', confirmLabel: 'End session', danger: true }))) return;
        setEnding(true);
        try { await endSession(session.id); onEnded(); } catch { setEnding(false); toast.error("Couldn't end the session", 'Check your connection and try again.'); }
    };
    return (
        <Shell venue={venue} court={court}>
            <div className="vq-center">
                <h1>You're on <span>{court.courtName}</span></h1>
                <p>Ask the referee to scan this code with their phone camera to start scoring.</p>
                <div className="vq-qr"><QRCodeSVG value={url} size={240} level="M" /></div>
                <p>{session.players.map(p => p.name).join(' · ')}</p>
            </div>
            <a className="adm-btn adm-btn--primary vq-cta" href={`#court-score/${joinKey}`}><Smartphone size={18} /> No referee? Score on this phone</a>
            <button type="button" className="adm-btn adm-btn--ghost vq-cta" disabled={ending} onClick={end}>{ending ? <Loader2 size={16} className="animate-spin" /> : null} End session</button>
        </Shell>
    );
};

export default CourtPlay;

/** − value + for a small number, next to the common choices. */
const Stepper: React.FC<{ value: number; min: number; max: number; onChange: (n: number) => void; label: string }> = ({ value, min, max, onChange, label }) => (
    <span className="vq-step" role="group" aria-label={label}>
        <button type="button" onClick={() => onChange(Math.max(min, value - 1))} disabled={value <= min} aria-label={`Fewer: ${label}`}>−</button>
        <b>{value}</b>
        <button type="button" onClick={() => onChange(Math.min(max, value + 1))} disabled={value >= max} aria-label={`More: ${label}`}>+</button>
    </span>
);
