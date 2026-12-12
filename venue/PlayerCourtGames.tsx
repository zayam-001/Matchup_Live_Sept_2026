// Player portal: games played on venue courts with this account's email (from court Quick Play).
import React, { useEffect, useState } from 'react';
import { getVenue, loadPlayerSessions, type CourtSession } from './venue';

interface Row { s: CourtSession; venue: string; played: number; won: number }

export const PlayerCourtGames: React.FC<{ email?: string }> = ({ email }) => {
    const [rows, setRows] = useState<Row[] | null>(null);
    useEffect(() => {
        if (!email) { setRows([]); return; }
        let live = true;
        (async () => {
            const res = await loadPlayerSessions(email);
            if (!res) { if (live) setRows([]); return; }
            const names = new Map<string, string>();
            await Promise.all([...new Set(res.sessions.map(s => s.venueId))].map(async id => names.set(id, (await getVenue(id).catch(() => null))?.name || '')));
            const out = res.sessions.map(s => {
                const me = s.players.findIndex(p => p.key === res.key);
                let played = 0, won = 0;
                for (const g of s.games) {
                    const side = s.teams[g.t1]?.players.includes(me) ? 1 : s.teams[g.t2]?.players.includes(me) ? 2 : 0;
                    if (!side) continue;
                    played++;
                    if (g.winner === side) won++;
                }
                return { s, venue: names.get(s.venueId) || '', played, won };
            }).filter(r => r.played);
            if (live) setRows(out);
        })().catch(e => { console.warn('court games', e); if (live) setRows([]); });
        return () => { live = false; };
    }, [email]);

    if (!rows) return <div className="qx-empty qx-empty--sm"><span>Loading…</span></div>;
    if (!rows.length) return <div className="qx-empty qx-empty--sm"><b>No court games yet</b><span>Scan the QR on a Match Up venue court screen and add your email to keep your games here.</span></div>;
    return (
        <div className="mx-rows">
            {rows.map(r => (
                <div key={r.s.id} className="mx-row">
                    <span className="mx-row__date"><b>{new Date(r.s.startedAt).toLocaleDateString([], { day: 'numeric' })}</b><small>{new Date(r.s.startedAt).toLocaleDateString([], { month: 'short', year: '2-digit' })}</small></span>
                    <span className="mx-row__main"><b>{[r.venue, r.s.courtName].filter(Boolean).join(' · ')}</b><small>{r.s.players.map(p => p.name.split(' ')[0]).join(', ')}</small></span>
                    <span className={`mx-chip ${r.won * 2 > r.played ? 'is-W' : ''}`}>{r.won}W {r.played - r.won}L</span>
                    <span className="mx-row__me">{r.played} game{r.played === 1 ? '' : 's'}</span>
                </div>
            ))}
        </div>
    );
};

export default PlayerCourtGames;
