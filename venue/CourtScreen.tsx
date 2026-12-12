// The court's LCD screen (#court/<courtId>): open once in the TV's browser and leave it. While a
// game is on it shows the match in the broadcast look; between games the last result; when the
// court is free, a big QR that opens Quick Play for this court.
import React, { useEffect, useMemo, useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Logo } from '../components/ui/Logo';
import { BroadcastMatchCard, FIP_FONT, getBroadcastPalette } from '../components/LiveScoreboard';
import { MatchStatus, type Match, type Tournament } from '../types';
import {
    courtPlayUrl, freshScore, getVenue, isSessionActive, sideTeam, subscribeCourt, subscribeCourtSession, teamLabel,
    type CourtSession, type Venue, type VenueCourt,
} from './venue';

const useNow = (ms = 1000) => {
    const [now, setNow] = useState(Date.now());
    useEffect(() => { const id = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(id); }, [ms]);
    return now;
};
const mmss = (ms: number) => { const s = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

/** Keeps the TV from sleeping while the page is open (where the browser allows it). */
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

/** The session as the broadcast card expects a tournament and a match. */
export const asBroadcast = (s: CourtSession, venue: Venue | null, court: VenueCourt | null) => {
    const tournament = {
        id: `venue-${s.venueId}`, name: court?.courtName || s.courtName, venue: venue?.name || '',
        teams: s.teams.map((_, i) => sideTeam(s, i)), categories: [], organizerLogo: venue?.logoUrl,
    } as unknown as Tournament;
    const game = s.games.length + 1;
    const current: Match | null = s.current ? {
        id: `${s.id}-${game}`, team1Id: `t${s.current.t1}`, team2Id: `t${s.current.t2}`,
        status: MatchStatus.IN_PROGRESS, score: s.current.score, courtName: court?.courtName || s.courtName, roundName: `Game ${game}`,
    } as unknown as Match : null;
    const g = s.games[s.games.length - 1];
    const last: Match | null = g ? {
        id: `${s.id}-${s.games.length}`, team1Id: `t${g.t1}`, team2Id: `t${g.t2}`,
        status: MatchStatus.COMPLETED, winnerTeamId: `t${g.winner === 1 ? g.t1 : g.t2}`, roundName: `Game ${s.games.length}`,
        score: { ...freshScore(false), p1SetScores: g.s1, p2SetScores: g.s2, p1Sets: g.s1.filter((x, i) => x > (g.s2[i] ?? 0)).length, p2Sets: g.s2.filter((x, i) => x > (g.s1[i] ?? 0)).length },
    } as unknown as Match : null;
    return { tournament, current, last };
};

export const CourtScreen: React.FC<{ courtId: string }> = ({ courtId }) => {
    useWakeLock();
    const now = useNow();
    const [court, setCourt] = useState<VenueCourt | null | undefined>(undefined);
    const [venue, setVenue] = useState<Venue | null>(null);
    const [session, setSession] = useState<CourtSession | null>(null);

    useEffect(() => subscribeCourt(courtId, setCourt), [courtId]);
    useEffect(() => { if (court?.venueId) getVenue(court.venueId).then(setVenue).catch(() => {}); }, [court?.venueId]);
    useEffect(() => subscribeCourtSession(courtId, setSession), [courtId]);
    // A session can go stale while the screen sits there (players left without ending it): re-check every tick.
    const live = isSessionActive(session, now) ? session : null;

    const theme = getBroadcastPalette(venue?.broadcastTheme ? ({ broadcastTheme: venue.broadcastTheme } as any) : null);
    const font = theme.font || FIP_FONT;
    const upright = theme.upright ? 'bc-upright' : '';
    const view = useMemo(() => live ? asBroadcast(live, venue, court || null) : null, [live, venue, court]);
    const left = live?.endsAt ? live.endsAt - now : null;
    const chip = { background: theme.chipBg, borderColor: theme.chipBorder };

    if (court === undefined) return <div className="fixed inset-0" style={{ background: theme.pageBg }} />;
    if (!court || court.archived) {
        return (
            <div className={`fixed inset-0 flex items-center justify-center text-center p-8 ${upright}`} style={{ background: theme.pageBg, color: theme.pageText, fontFamily: font }}>
                <div>
                    <div className="italic font-bold uppercase text-[6vh]">Court not found</div>
                    <p className="mt-3 text-[2.4vh] opacity-70">This screen link is no longer active. Ask the venue for the court's new link.</p>
                </div>
            </div>
        );
    }

    return (
        <div className={`fixed inset-0 flex flex-col overflow-hidden p-[3%] sm:p-[2.5%] gap-[1.8vh] select-none ${upright}`} style={{ background: theme.pageBg, color: theme.pageText, fontFamily: font }}>
            <header className="shrink-0 grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-4 min-h-[10vh]">
                <div className="flex items-center gap-[1.2vw] min-w-0">
                    <Logo size={84} variant="white" color={theme.logoColor} className="shrink-0 !w-[clamp(48px,8vh,84px)] !h-auto aspect-[800/586]" />
                    <span className="font-bold italic uppercase leading-none tracking-tight text-[clamp(20px,3.6vh,40px)]">Matchup</span>
                    {venue?.logoUrl && (
                        <>
                            <span className="w-px h-[clamp(28px,5.5vh,64px)] shrink-0" style={{ background: theme.pageMuted }} />
                            <img src={venue.logoUrl} alt={venue.name} className="h-[clamp(36px,7vh,80px)] w-auto max-w-[18vw] object-contain" />
                        </>
                    )}
                </div>
                <div className="text-center min-w-0">
                    <div className="italic font-bold uppercase tracking-tight truncate leading-[1.1] px-[0.2em] text-[clamp(22px,5.4vh,72px)]">{court.courtName}</div>
                    {venue?.name && <div className="mt-[0.6vh] text-[clamp(10px,1.5vh,18px)] font-bold tracking-[0.35em] uppercase truncate" style={{ color: theme.pageMuted }}>{venue.name}</div>}
                </div>
                <div className="flex flex-col items-end gap-[0.8vh]">
                    {live && (
                        <div className="inline-flex items-center gap-2 rounded-md border px-3 py-1 text-[clamp(11px,1.6vh,20px)] font-bold uppercase tracking-widest" style={chip}>
                            <span className="w-2 h-2 rounded-full bg-[#ff3b3b] animate-pulse shadow-[0_0_8px_#ff3b3b]" /> {view?.current ? 'Live' : 'In play'}
                        </div>
                    )}
                    {left !== null && (
                        <div className="rounded-md border px-3 py-1 text-[clamp(11px,1.6vh,20px)] font-bold uppercase tracking-widest tabular-nums" style={{ ...chip, color: left < 5 * 60000 ? '#FF8A5B' : undefined }}>
                            {left > 0 ? `Booking ${mmss(left)} left` : 'Booking time up'}
                        </div>
                    )}
                </div>
            </header>

            <main className="relative flex-1 min-h-0 flex items-center justify-center">
                {live && view?.current ? (
                    <div className="w-full max-w-[1500px] h-[68%] [container-type:size]">
                        <BroadcastMatchCard match={view.current} tournament={view.tournament} theme={theme} live={false} />
                    </div>
                ) : live ? (
                    <div className="w-full max-w-[1500px] flex flex-col items-center gap-[3vh]">
                        <div className="font-bold uppercase tracking-[0.25em] text-[clamp(12px,2.2vh,26px)]" style={{ color: theme.pageMuted }}>
                            {live.games.length ? `Game ${live.games.length + 1} up next` : 'Picking teams'}
                        </div>
                        {view?.last ? (
                            <div className="w-full h-[46vh] [container-type:size]">
                                <BroadcastMatchCard match={view.last} tournament={view.tournament} theme={theme} live={false} />
                            </div>
                        ) : (
                            <div className="italic font-bold uppercase text-center leading-[1.05] text-[clamp(30px,7vh,88px)]">
                                {live.players.map(p => p.name.split(' ')[0]).join(' · ')}
                            </div>
                        )}
                        {live.games.length > 0 && <SessionTable s={live} muted={theme.pageMuted} />}
                    </div>
                ) : (
                    <div className="h-full flex flex-col md:flex-row items-center justify-center gap-[4vh] md:gap-[5vw] text-center md:text-left">
                        <div className="shrink-0 bg-white rounded-[2vh] p-[2.2vh] shadow-2xl">
                            <QRCodeSVG value={courtPlayUrl(court.id)} size={512} level="M" className="block !w-[min(42vh,70vw)] md:!w-[min(50vh,36vw)] !h-auto"
                                imageSettings={{ src: '/apple-touch-icon.png', height: 72, width: 72, excavate: true }} />
                        </div>
                        <div className="max-w-[90vw] md:max-w-[42vw]">
                            <div className="font-bold uppercase tracking-[0.25em] text-[clamp(12px,2.2vh,26px)]" style={{ color: theme.pageMuted }}>{court.courtName} is free</div>
                            <div className="italic font-bold uppercase leading-[1.05] mt-[1.2vh] text-[clamp(34px,8vh,96px)]">Scan to<br />start your game</div>
                            <ol className="mt-[2.4vh] space-y-[1vh] font-semibold text-[clamp(14px,2.6vh,30px)]">
                                <li>1. Scan the code with your phone camera</li>
                                <li>2. Add your players and the booking time</li>
                                <li>3. Score it, and watch it live on this screen</li>
                            </ol>
                            <div className="font-bold uppercase tracking-[0.18em] mt-[2.4vh] text-[clamp(12px,2vh,24px)]" style={{ color: theme.pageMuted }}>matchup.com.pk</div>
                        </div>
                    </div>
                )}
            </main>
        </div>
    );
};

/** Games won per team this session, for the between-games screen. */
const SessionTable: React.FC<{ s: CourtSession; muted: string }> = ({ s, muted }) => {
    const rows = s.teams.map((t, i) => ({
        name: teamLabel(s, t),
        won: s.games.filter(g => (g.winner === 1 ? g.t1 : g.t2) === i).length,
        played: s.games.filter(g => g.t1 === i || g.t2 === i).length,
    })).filter(r => r.played).sort((a, b) => b.won - a.won);
    return (
        <div className="flex flex-wrap justify-center gap-[2vw] text-[clamp(14px,2.4vh,28px)] font-bold uppercase">
            {rows.map(r => <span key={r.name}>{r.name} <span style={{ color: muted }}>{r.won}/{r.played} won</span></span>)}
        </div>
    );
};

export default CourtScreen;
