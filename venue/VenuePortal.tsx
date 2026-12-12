// The venue owner's portal (admin login with a venue account): the same shell as the organiser
// portal, but instead of tournaments it has a dashboard across all courts, the courts of each sport
// switched on in the control panel (rename, add, screen links, per-court stats) and a local leaderboard.
import React, { useEffect, useMemo, useState } from 'react';
import { Activity, Check, Clock, Copy, ExternalLink, Info, LayoutDashboard, Loader2, LogOut, Pencil, Plus, QrCode, Trash2, Trophy, Users, X } from 'lucide-react';
import { QRCodeSVG } from 'qrcode.react';
import '../components/admin.css';
import './venue.css';
import { AdminShell, type ShellSection } from '../components/AdminShell';
import { confirmDialog } from '../components/ui/ConfirmDialog';
import { toast } from '../components/Toast';
import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../services/storage';
import {
    SPORT_LABEL, addCourt, courtSport, archiveCourt, courtPlayUrl, courtScreenUrl, fmtHours, isSessionActive, leaderboard, renameCourt, sessionMinutes, sportsOf, statsOf,
    subscribeCourts, subscribeMyVenue, subscribeVenueSessions, teamLabel, type CourtSession, type Venue, type VenueCourt, type VenueSport,
} from './venue';
import { Filters, VenueDashboard, inRange, prevOf, rangeOf, type Range } from './VenueDashboard';

const dayKey = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`; };
const when = (ms: number) => new Date(ms).toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });

type View = { kind: 'dashboard' } | { kind: 'sport'; sport: VenueSport } | { kind: 'court'; id: string } | { kind: 'leaderboard' };

export const VenuePortal: React.FC<{ onLogout?: () => void }> = ({ onLogout }) => {
    // Wait for Firebase to restore the sign-in after a reload before deciding there's no venue.
    const [user, setUser] = useState(() => auth?.currentUser || null);
    const [authReady, setAuthReady] = useState(!!auth?.currentUser);
    useEffect(() => auth ? onAuthStateChanged(auth, u => { setUser(u); setAuthReady(true); }) : undefined, []);
    const [venue, setVenue] = useState<Venue | null | undefined>(undefined);
    const [courts, setCourts] = useState<VenueCourt[]>([]);
    const [range, setRange] = useState<Range>(() => rangeOf('7d'));
    const [picked, setPicked] = useState<string[]>([]);
    const [sessions, setSessions] = useState<CourtSession[] | null>(null);
    const [view, setView] = useState<View>({ kind: 'dashboard' });
    const [collapsed, setCollapsed] = useState(false);
    const [mobileOpen, setMobileOpen] = useState(false);

    useEffect(() => {
        if (!authReady) return;
        if (!user) { setVenue(null); return; }
        return subscribeMyVenue(user.uid, setVenue);
    }, [authReady, user?.uid]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => venue ? subscribeCourts(venue.id, setCourts) : undefined, [venue?.id]); // eslint-disable-line react-hooks/exhaustive-deps
    useEffect(() => {
        if (!venue) return;
        setSessions(null);
        // From the start of the previous period, so the dashboard can compare.
        return subscribeVenueSessions(venue.id, prevOf(range).from, setSessions, () => toast.error("Couldn't load your stats", 'Refresh the page to try again.'));
    }, [venue?.id, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps

    const sports = sportsOf(venue);
    const go = (v: View) => { setView(v); setMobileOpen(false); };
    const sections: ShellSection[] = [
        { items: [{ key: 'dash', label: 'Dashboard', icon: <LayoutDashboard size={18} />, active: view.kind === 'dashboard', onClick: () => go({ kind: 'dashboard' }) }] },
        { title: 'Courts', items: sports.map(sp => ({ key: sp, label: SPORT_LABEL[sp], icon: <Activity size={18} />, active: (view.kind === 'sport' && view.sport === sp) || (view.kind === 'court' && courtSport(courts.find(c => c.id === view.id)) === sp), onClick: () => go({ kind: 'sport', sport: sp }) })) },
        { items: [{ key: 'board', label: 'Leaderboard', icon: <Trophy size={18} />, active: view.kind === 'leaderboard', onClick: () => go({ kind: 'leaderboard' }) }] },
    ];
    const footer = [{ key: 'out', label: 'Log out', icon: <LogOut size={18} />, onClick: () => onLogout?.(), tone: 'danger' as const }];
    const crumb = view.kind === 'dashboard' ? 'Dashboard' : view.kind === 'leaderboard' ? 'Leaderboard' : view.kind === 'sport' ? SPORT_LABEL[view.sport] : courts.find(c => c.id === view.id)?.courtName || 'Court';

    if (venue === undefined) return <div className="adm min-h-screen flex items-center justify-center"><Loader2 className="animate-spin text-white" /></div>;
    if (!venue) {
        return (
            <div className="adm vq"><div className="vq__wrap"><div className="vq-card">
                <h2>No venue is linked to this account</h2>
                <p>Ask the Matchup team to link your venue to {user?.email || 'this email'} in the control panel.</p>
                <button type="button" className="adm-btn adm-btn--ghost" onClick={() => onLogout?.()}><LogOut size={16} /> Log out</button>
            </div></div></div>
        );
    }

    const inPeriod = sessions ? sessions.filter(inRange(range)) : null;
    const periodPicker = <Filters range={range} onRange={setRange} />;

    return (
        <AdminShell collapsed={collapsed} onToggle={() => setCollapsed(c => !c)} mobileOpen={mobileOpen} setMobileOpen={setMobileOpen}
            sections={sections} footer={footer} crumbs={[venue.name, crumb]} userEmail={user?.email || undefined} userName={venue.name} roleLabel="Venue">
            <div className="adm" style={{ display: 'grid', gap: 18 }}>
                {view.kind === 'dashboard' && <VenueDashboard venue={venue} courts={courts} sessions={sessions} range={range} picked={picked} onCourt={id => go({ kind: 'court', id })}
                    filters={<Filters range={range} onRange={setRange} courts={courts} picked={picked} onPick={setPicked} />} />}
                {view.kind === 'sport' && <Courts venue={venue} sport={view.sport} courts={courts} sessions={inPeriod} picker={periodPicker} onCourt={id => go({ kind: 'court', id })} />}
                {view.kind === 'court' && <CourtDetail court={courts.find(c => c.id === view.id)} sessions={inPeriod} picker={periodPicker} onBack={() => go({ kind: 'sport', sport: courtSport(courts.find(c => c.id === view.id)) })} />}
                {view.kind === 'leaderboard' && <Board sessions={inPeriod} picker={periodPicker} />}
            </div>
        </AdminShell>
    );
};

const Head: React.FC<{ eyebrow: string; title: React.ReactNode; sub?: string; right?: React.ReactNode }> = ({ eyebrow, title, sub, right }) => (
    <div className="adm-head" style={{ marginBottom: 4 }}>
        <div><span className="adm-eyebrow">{eyebrow}</span><h1 className="adm-title">{title}</h1>{sub && <p className="adm-sub">{sub}</p>}</div>
        {right}
    </div>
);
const Loading = () => <div className="admx-card vp-muted"><Loader2 size={16} className="animate-spin" style={{ display: 'inline', marginRight: 8 }} />Loading stats…</div>;

const Kpis: React.FC<{ sessions: CourtSession[]; courts: number }> = ({ sessions, courts }) => {
    const st = statsOf(sessions);
    const days = new Set(sessions.map(s => dayKey(s.startedAt))).size || 1;
    return (
        <div className="vp-grid">
            <div className="admx-card vp-kpi"><span>Hours played</span><strong>{fmtHours(st.minutes)}</strong><small>{courts ? `${fmtHours(Math.round(st.minutes / courts / days))} per court per active day` : ''}</small></div>
            <div className="admx-card vp-kpi"><span>Games played</span><strong>{st.games}</strong><small>{(st.games / days).toFixed(1)} per active day</small></div>
            <div className="admx-card vp-kpi"><span>Bookings</span><strong>{st.sessions}</strong><small>Quick Play sessions</small></div>
            <div className="admx-card vp-kpi"><span>Player visits</span><strong>{st.players}</strong><small>{new Set(sessions.flatMap(s => s.playerKeys || [])).size} with stats (gave an email)</small></div>
        </div>
    );
};

// ---------------------------------------------------------------- courts

const copy = (text: string, what: string) => navigator.clipboard?.writeText(text).then(() => toast.success(`${what} copied`), () => toast.error("Couldn't copy", text));

const Courts: React.FC<{ venue: Venue; sport: VenueSport; courts: VenueCourt[]; sessions: CourtSession[] | null; picker: React.ReactNode; onCourt: (id: string) => void }> = ({ venue, sport, courts, sessions, picker, onCourt }) => {
    const list = courts.filter(c => courtSport(c) === sport);
    const [adding, setAdding] = useState(false);
    const [name, setName] = useState('');
    const [busy, setBusy] = useState(false);
    if (sport !== 'padel') {
        return (
            <>
                <Head eyebrow="Courts" title={<>{SPORT_LABEL[sport]} <span>courts</span></>} />
                <div className="admx-card"><p className="vp-muted">{SPORT_LABEL[sport]} courts with live screens and Quick Play are coming soon. Padel is ready now.</p></div>
            </>
        );
    }
    const add = async () => {
        setBusy(true);
        try { await addCourt(venue.id, name || `Court ${list.length + 1}`, sport, courts); setName(''); setAdding(false); toast.success('Court added'); }
        catch (e: any) { toast.error("Couldn't add the court", e?.code === 'permission-denied' ? 'Your account is not allowed to change this venue.' : e?.message); }
        finally { setBusy(false); }
    };
    return (
        <>
            <Head eyebrow="Courts" title={<>{SPORT_LABEL[sport]} <span>courts</span></>} sub="Open each court's screen link on its LCD and leave it running. Players scan the QR on it to start a game." right={picker} />
            {list.map(c => <CourtCard key={c.id} court={c} courts={courts} sessions={sessions?.filter(s => s.courtId === c.id) || null} onOpen={() => onCourt(c.id)} />)}
            {list.length === 0 && <div className="admx-card vp-muted">No {SPORT_LABEL[sport].toLowerCase()} courts yet. Add your first one below.</div>}
            {adding ? (
                <div className="admx-card" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                    <input className="adm-input" style={{ flex: 1, minWidth: 200 }} autoFocus maxLength={40} placeholder={`Court ${list.length + 1}`} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => e.key === 'Enter' && add()} aria-label="New court name" />
                    <button type="button" className="adm-btn adm-btn--primary" disabled={busy} onClick={add}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Check size={16} />} Add court</button>
                    <button type="button" className="adm-btn adm-btn--ghost" onClick={() => setAdding(false)}><X size={16} /> Cancel</button>
                </div>
            ) : (
                <button type="button" className="adm-btn adm-btn--primary" style={{ justifySelf: 'start' }} onClick={() => setAdding(true)}><Plus size={16} /> Add a court</button>
            )}
        </>
    );
};

const CourtCard: React.FC<{ court: VenueCourt; courts: VenueCourt[]; sessions: CourtSession[] | null; onOpen: () => void }> = ({ court, courts, sessions, onOpen }) => {
    const [editing, setEditing] = useState(false);
    const [name, setName] = useState(court.courtName);
    const [showQr, setShowQr] = useState(false);
    const st = statsOf(sessions || []);
    const live = (sessions || []).find(s => isSessionActive(s));
    const save = async () => {
        try { await renameCourt(court, name, courts); setEditing(false); toast.success('Court renamed', 'The screen updates by itself.'); }
        catch (e: any) { toast.error("Couldn't rename the court", e?.message); }
    };
    const remove = async () => {
        if (live) { toast.warning(`${court.courtName} is in play`, 'Remove it once the game has finished.'); return; }
        if (!(await confirmDialog({ title: `Remove ${court.courtName}?`, body: 'Its screen link stops working. Past games stay in your stats.', confirmLabel: 'Remove court', danger: true }))) return;
        try { await archiveCourt(court); toast.success('Court removed'); } catch { toast.error("Couldn't remove the court"); }
    };
    return (
        <div className="admx-card vp-court">
            <div className="vp-court__head">
                {editing ? (
                    <div style={{ display: 'flex', gap: 8, flex: 1, minWidth: 220 }}>
                        <input className="adm-input" autoFocus maxLength={40} value={name} onChange={e => setName(e.target.value)} onKeyDown={e => { if (e.key === 'Enter') save(); if (e.key === 'Escape') setEditing(false); }} aria-label="Court name" />
                        <button type="button" className="adm-btn adm-btn--primary" onClick={save}><Check size={16} /></button>
                        <button type="button" className="adm-btn adm-btn--ghost" onClick={() => { setEditing(false); setName(court.courtName); }}><X size={16} /></button>
                    </div>
                ) : (
                    <button type="button" className="vp-court__name" onClick={onOpen}><span className={`vp-dot ${live ? 'is-live' : ''}`} />{court.courtName}{live && <span className="vp-muted" style={{ fontWeight: 600 }}>· in play ({live.hostName})</span>}</button>
                )}
                <div className="vp-actions">
                    <a className="adm-btn adm-btn--ghost" href={courtScreenUrl(court.id)} target="_blank" rel="noreferrer"><ExternalLink size={14} /> Open screen</a>
                    <button type="button" className="adm-btn adm-btn--ghost" onClick={() => copy(courtScreenUrl(court.id), 'Screen link')}><Copy size={14} /> Copy screen link</button>
                    <button type="button" className="adm-btn adm-btn--ghost" onClick={() => setShowQr(q => !q)}><QrCode size={14} /> Play QR</button>
                    {!editing && <button type="button" className="adm-btn adm-btn--ghost" onClick={() => setEditing(true)}><Pencil size={14} /> Rename</button>}
                    <button type="button" className="adm-btn adm-btn--ghost" onClick={remove} aria-label={`Remove ${court.courtName}`}><Trash2 size={14} /></button>
                </div>
            </div>
            {showQr && (
                <div style={{ display: 'flex', gap: 16, alignItems: 'center', flexWrap: 'wrap' }}>
                    <div className="vq-qr"><QRCodeSVG value={courtPlayUrl(court.id)} size={140} /></div>
                    <p className="vp-muted" style={{ maxWidth: 360 }}>The court screen already shows this QR when the court is free. Print it as a backup sticker for the court if you like.</p>
                </div>
            )}
            {sessions ? (
                <div className="vp-stats">
                    <div><b>{fmtHours(st.minutes)}</b><span>hours played</span></div>
                    <div><b>{st.games}</b><span>games</span></div>
                    <div><b>{st.sessions}</b><span>bookings</span></div>
                    <div><b>{st.players}</b><span>player visits</span></div>
                </div>
            ) : <p className="vp-muted">Loading…</p>}
        </div>
    );
};

const CourtDetail: React.FC<{ court?: VenueCourt; sessions: CourtSession[] | null; picker: React.ReactNode; onBack: () => void }> = ({ court, sessions, picker, onBack }) => {
    if (!court) return <div className="admx-card"><p className="vp-muted">This court was removed.</p><button type="button" className="adm-btn adm-btn--ghost" onClick={onBack}>Back to courts</button></div>;
    const mine = (sessions || []).filter(s => s.courtId === court.id);
    return (
        <>
            <Head eyebrow="Court" title={<>{court.courtName} <span>stats</span></>} right={picker} />
            <button type="button" className="adm-btn adm-btn--ghost" style={{ justifySelf: 'start' }} onClick={onBack}>Back to courts</button>
            {!sessions ? <Loading /> : (
                <>
                    <Kpis sessions={mine} courts={1} />
                    <div className="admx-card" style={{ overflowX: 'auto' }}>
                        <h3 style={{ fontWeight: 800, marginBottom: 8 }}><Users size={16} style={{ display: 'inline', marginRight: 6 }} />Who played</h3>
                        {mine.length === 0 ? <p className="vp-muted">No games on this court in this period.</p> : (
                            <table className="vp-table">
                                <thead><tr><th>When</th><th>Players</th><th className="num">Games</th><th className="num">Time</th><th>Results</th></tr></thead>
                                <tbody>{mine.map(s => (
                                    <tr key={s.id}>
                                        <td className="vp-muted" style={{ whiteSpace: 'nowrap' }}>{when(s.startedAt)}{isSessionActive(s) && <b style={{ color: '#34D399' }}> · live</b>}</td>
                                        <td>{s.players.map(p => p.name).join(', ')}</td>
                                        <td className="num">{s.games.length}</td>
                                        <td className="num"><Clock size={12} style={{ display: 'inline', marginRight: 4 }} />{fmtHours(sessionMinutes(s))}</td>
                                        <td className="vp-muted">{s.games.slice(-3).map(g => `${teamLabel(s, s.teams[g.winner === 1 ? g.t1 : g.t2])} ${g.s1.map((x, i) => g.winner === 1 ? `${x}-${g.s2[i] ?? 0}` : `${g.s2[i] ?? 0}-${x}`).join(' ')}`).join(' · ') || '-'}</td>
                                    </tr>
                                ))}</tbody>
                            </table>
                        )}
                    </div>
                </>
            )}
        </>
    );
};

// ---------------------------------------------------------------- leaderboard

const Board: React.FC<{ sessions: CourtSession[] | null; picker: React.ReactNode }> = ({ sessions, picker }) => {
    const rows = useMemo(() => leaderboard(sessions || []), [sessions]);
    return (
        <>
            <Head eyebrow="Leaderboard" title={<>Venue <span>leaderboard</span></>} sub="Ranked by games won, then win rate." right={picker} />
            <div className="vq-info"><Info size={16} /><span>Only players who added their email when setting up Quick Play appear here. Players without an email still count in court stats.</span></div>
            {!sessions ? <Loading /> : (
                <div className="admx-card" style={{ overflowX: 'auto' }}>
                    {rows.length === 0 ? <p className="vp-muted">No ranked players in this period yet.</p> : (
                        <table className="vp-table">
                            <thead><tr><th>#</th><th>Player</th><th className="num">Won</th><th className="num">Played</th><th className="num">Win rate</th><th className="num">Visits</th></tr></thead>
                            <tbody>{rows.map((r, i) => (
                                <tr key={r.key}><td>{i + 1}</td><td><b>{r.name}</b></td><td className="num">{r.won}</td><td className="num">{r.played}</td><td className="num">{Math.round((r.won / r.played) * 100)}%</td><td className="num">{r.sessions}</td></tr>
                            ))}</tbody>
                        </table>
                    )}
                </div>
            )}
        </>
    );
};

export default VenuePortal;
