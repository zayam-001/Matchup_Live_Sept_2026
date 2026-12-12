// The venue owner's dashboard: filters (date range, courts), headline numbers against the previous
// period, an activity chart, court share, utilisation, peak times, live courts, recent bookings and
// top players. Charts are plain SVG, so the page adds no chart library.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, CalendarDays, Clock, Flame, Gauge, Radio, Timer, Trophy, Users, Zap } from 'lucide-react';
import { fmtHours, isSessionActive, leaderboard, sessionMinutes, statsOf, type CourtSession, type Venue, type VenueCourt } from './venue';

// ---------------------------------------------------------------- date ranges

export type PresetId = 'today' | 'yesterday' | '7d' | '30d' | 'month' | 'lastMonth' | 'year' | 'custom';
export interface Range { preset: PresetId; from: number; to: number }
export const PRESETS: { id: PresetId; label: string }[] = [
    { id: 'today', label: 'Today' }, { id: 'yesterday', label: 'Yesterday' }, { id: '7d', label: '7 days' }, { id: '30d', label: '30 days' },
    { id: 'month', label: 'This month' }, { id: 'lastMonth', label: 'Last month' }, { id: 'year', label: 'This year' }, { id: 'custom', label: 'Custom' },
];
const DAY = 86400000;
const addDays = (ms: number, n: number) => { const d = new Date(ms); d.setDate(d.getDate() + n); return d.getTime(); };
const startOfDay = (ms: number) => { const d = new Date(ms); d.setHours(0, 0, 0, 0); return d.getTime(); };

export const rangeOf = (preset: PresetId, custom?: { from: number; to: number }): Range => {
    const today = startOfDay(Date.now());
    const now = new Date(today);
    const y = now.getFullYear(), m = now.getMonth();
    const tomorrow = addDays(today, 1);
    switch (preset) {
        case 'today': return { preset, from: today, to: tomorrow };
        case 'yesterday': return { preset, from: addDays(today, -1), to: today };
        case '30d': return { preset, from: addDays(today, -29), to: tomorrow };
        case 'month': return { preset, from: new Date(y, m, 1).getTime(), to: tomorrow };
        case 'lastMonth': return { preset, from: new Date(y, m - 1, 1).getTime(), to: new Date(y, m, 1).getTime() };
        case 'year': return { preset, from: new Date(y, 0, 1).getTime(), to: tomorrow };
        case 'custom': return { preset, from: custom?.from ?? addDays(today, -6), to: custom?.to ?? tomorrow };
        default: return { preset: '7d', from: addDays(today, -6), to: tomorrow };
    }
};
/** The same length of time just before the range, for "vs previous period". */
export const prevOf = (r: Range) => ({ from: r.from - (r.to - r.from), to: r.from });
export const inRange = (r: { from: number; to: number }) => (s: CourtSession) => s.startedAt >= r.from && s.startedAt < r.to;

const toInput = (ms: number) => { const d = new Date(ms); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const fromInput = (v: string) => { const [y, m, d] = v.split('-').map(Number); return new Date(y, m - 1, d).getTime(); };

/** Date presets, a custom range and (on the dashboard) which courts to include. */
export const Filters: React.FC<{ range: Range; onRange: (r: Range) => void; courts?: VenueCourt[]; picked?: string[]; onPick?: (ids: string[]) => void }> = ({ range, onRange, courts, picked = [], onPick }) => {
    const toggle = (id: string) => onPick?.(picked.includes(id) ? picked.filter(x => x !== id) : [...picked, id]);
    return (
        <div className="vd-filters">
            <div className="vd-seg" role="tablist" aria-label="Date range">
                {PRESETS.map(p => <button type="button" key={p.id} className={range.preset === p.id ? 'is-on' : ''} onClick={() => onRange(rangeOf(p.id, range))}>{p.label}</button>)}
            </div>
            {range.preset === 'custom' && (
                <div className="vd-dates">
                    <CalendarDays size={14} />
                    <input type="date" aria-label="From" value={toInput(range.from)} max={toInput(range.to - 1)} onChange={e => e.target.value && onRange({ preset: 'custom', from: fromInput(e.target.value), to: range.to })} />
                    <span>to</span>
                    <input type="date" aria-label="To" value={toInput(range.to - 1)} min={toInput(range.from)} onChange={e => e.target.value && onRange({ preset: 'custom', from: range.from, to: addDays(fromInput(e.target.value), 1) })} />
                </div>
            )}
            {courts && courts.length > 1 && (
                <div className="vd-courts" aria-label="Courts">
                    <button type="button" className={picked.length === 0 ? 'is-on' : ''} onClick={() => onPick?.([])}>All courts</button>
                    {courts.map(c => <button type="button" key={c.id} className={picked.includes(c.id) ? 'is-on' : ''} onClick={() => toggle(c.id)}>{c.courtName}</button>)}
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------- helpers

/** Hours a court is open each day, for utilisation. */
const OPEN_HOURS = 16;
const COLORS = ['#C6F432', '#6FD84F', '#2FB36B', '#1D8A5F', '#9BE7C4', '#E2F79B', '#4C7A3A', '#B4C7A0'];
const pct = (cur: number, prev: number) => prev > 0 ? Math.round(((cur - prev) / prev) * 100) : cur > 0 ? null : 0;
const ago = (ms: number) => {
    const m = Math.round((Date.now() - ms) / 60000);
    if (m < 1) return 'just now';
    if (m < 60) return `${m}m ago`;
    if (m < 1440) return `${Math.round(m / 60)}h ago`;
    return new Date(ms).toLocaleDateString([], { day: 'numeric', month: 'short' });
};
const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const hourLabel = (h: number) => `${((h + 11) % 12) + 1}${h < 12 || h === 24 ? 'am' : 'pm'}`;

const useWidth = <T extends HTMLElement>() => {
    const ref = useRef<T>(null);
    const [w, setW] = useState(600);
    useEffect(() => {
        if (!ref.current) return;
        const ro = new ResizeObserver(([e]) => setW(Math.max(200, e.contentRect.width)));
        ro.observe(ref.current);
        return () => ro.disconnect();
    }, []);
    return [ref, w] as const;
};

/** Monotone cubic path through points: smooth, never dips below the data. */
const smooth = (pts: [number, number][]) => {
    const n = pts.length;
    if (n === 0) return '';
    if (n === 1) return `M${pts[0][0]},${pts[0][1]}`;
    const dx: number[] = [], m: number[] = [], t: number[] = [];
    for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / (dx[i] || 1); }
    t[0] = m[0]; t[n - 1] = m[n - 2];
    for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (m[i - 1] + m[i]) / 2;
    for (let i = 0; i < n - 1; i++) {
        if (m[i] === 0) { t[i] = 0; t[i + 1] = 0; continue; }
        const a = t[i] / m[i], b = t[i + 1] / m[i], h = a * a + b * b;
        if (h > 9) { const k = 3 / Math.sqrt(h); t[i] = k * a * m[i]; t[i + 1] = k * b * m[i]; }
    }
    let d = `M${pts[0][0]},${pts[0][1]}`;
    for (let i = 0; i < n - 1; i++) {
        const [x0, y0] = pts[i], [x1, y1] = pts[i + 1], s = dx[i] / 3;
        d += ` C${x0 + s},${y0 + t[i] * s} ${x1 - s},${y1 - t[i + 1] * s} ${x1},${y1}`;
    }
    return d;
};

// ---------------------------------------------------------------- pieces

const Delta: React.FC<{ v: number | null; label?: string }> = ({ v, label = 'vs previous period' }) => (
    <span className="vd-delta">
        {v === null ? <b className="is-up">New</b> : <b className={v > 0 ? 'is-up' : v < 0 ? 'is-down' : ''}>{v > 0 ? <ArrowUpRight size={13} /> : v < 0 ? <ArrowDownRight size={13} /> : null}{Math.abs(v)}%</b>}
        <span>{label}</span>
    </span>
);

const Kpi: React.FC<{ label: string; value: React.ReactNode; icon: React.ReactNode; delta: number | null; foot?: string }> = ({ label, value, icon, delta, foot }) => (
    <div className="admx-card vd-kpi vd-c3">
        <div className="vd-kpi__top"><span>{label}</span><i>{icon}</i></div>
        <strong>{value}</strong>
        <Delta v={delta} />
        {foot && <small>{foot}</small>}
    </div>
);

const GaugeCard: React.FC<{ value: number; prev: number }> = ({ value, prev }) => {
    const v = Math.min(100, Math.max(0, value));
    const C = Math.PI * 46;
    return (
        <div className="admx-card vd-kpi vd-c3">
            <div className="vd-kpi__top"><span>Court utilisation</span><i><Gauge size={16} /></i></div>
            <div className="vd-gauge">
                <svg viewBox="0 0 110 62" aria-hidden="true">
                    <path d="M9 56 A46 46 0 0 1 101 56" fill="none" stroke="rgba(255,255,255,.08)" strokeWidth="10" strokeLinecap="round" />
                    <path d="M9 56 A46 46 0 0 1 101 56" fill="none" stroke="url(#vdg)" strokeWidth="10" strokeLinecap="round" strokeDasharray={`${(v / 100) * C} ${C}`} />
                    <defs><linearGradient id="vdg" x1="0" x2="1"><stop offset="0" stopColor="#2FB36B" /><stop offset="1" stopColor="#C6F432" /></linearGradient></defs>
                </svg>
                <strong>{Math.round(v)}%</strong>
            </div>
            <Delta v={prev > 0 ? Math.round(v - prev) : null} label="points vs previous" />
            <small>Booked time out of {OPEN_HOURS} open hours a day per court</small>
        </div>
    );
};

type Metric = 'hours' | 'games' | 'bookings';
const METRICS: { id: Metric; label: string }[] = [{ id: 'hours', label: 'Hours' }, { id: 'games', label: 'Games' }, { id: 'bookings', label: 'Bookings' }];
const valueOf = (s: CourtSession, m: Metric) => m === 'hours' ? sessionMinutes(s) / 60 : m === 'games' ? (s.games?.length || 0) : 1;

const ActivityChart: React.FC<{ cur: CourtSession[]; prev: CourtSession[]; range: Range }> = ({ cur, prev, range }) => {
    const [metric, setMetric] = useState<Metric>('hours');
    const [hover, setHover] = useState<number | null>(null);
    const [ref, W] = useWidth<HTMLDivElement>();
    const span = range.to - range.from;
    const buckets = useMemo(() => {
        const out: { start: number; label: string; long: string }[] = [];
        if (span <= DAY + 3600000) {
            for (let h = 0; h < 24; h++) { const s = range.from + h * 3600000; out.push({ start: s, label: h % 3 === 0 ? hourLabel(h) : '', long: `${hourLabel(h)} to ${hourLabel(h + 1)}` }); }
        } else if (span <= 62 * DAY) {
            for (let s = range.from; s < range.to; s = addDays(s, 1)) {
                const d = new Date(s);
                out.push({ start: s, label: d.toLocaleDateString([], { day: 'numeric', month: 'short' }), long: d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' }) });
            }
            const every = Math.ceil(out.length / 8);
            out.forEach((b, i) => { if (i % every !== 0) b.label = ''; });
        } else {
            const d = new Date(range.from); d.setDate(1);
            for (let s = d.getTime(); s < range.to; s = new Date(new Date(s).getFullYear(), new Date(s).getMonth() + 1, 1).getTime()) {
                const x = new Date(s);
                out.push({ start: Math.max(s, range.from), label: x.toLocaleDateString([], { month: 'short' }), long: x.toLocaleDateString([], { month: 'long', year: 'numeric' }) });
            }
        }
        return out;
    }, [range.from, range.to, span]);
    const idx = (ms: number) => { let i = -1; for (let k = 0; k < buckets.length && buckets[k].start <= ms; k++) i = k; return i; };
    const series = (list: CourtSession[], shift: number) => {
        const v = buckets.map(() => 0);
        for (const s of list) { const i = idx(s.startedAt + shift); if (i >= 0) v[i] += valueOf(s, metric); }
        return v;
    };
    const a = series(cur, 0), b = series(prev, span);
    const max = Math.max(1, ...a, ...b) * 1.12;
    const H = 230, top = 10, bottom = 26, n = Math.max(1, buckets.length - 1);
    const x = (i: number) => (buckets.length === 1 ? W / 2 : (i / n) * W);
    const y = (v: number) => top + (1 - v / max) * (H - top - bottom);
    const line = smooth(a.map((v, i) => [x(i), y(v)]));
    const prevLine = smooth(b.map((v, i) => [x(i), y(v)]));
    const fmt = (v: number) => metric === 'hours' ? fmtHours(Math.round(v * 60)) : String(Math.round(v));
    const total = a.reduce((s, v) => s + v, 0), totalPrev = b.reduce((s, v) => s + v, 0);
    return (
        <div className="admx-card vd-c8">
            <div className="vd-head">
                <div><h3>Activity</h3><p><b>{fmt(total)}</b> {metric} this period · <Delta v={pct(total, totalPrev)} /></p></div>
                <div className="vd-seg vd-seg--sm">{METRICS.map(m => <button type="button" key={m.id} className={metric === m.id ? 'is-on' : ''} onClick={() => setMetric(m.id)}>{m.label}</button>)}</div>
            </div>
            <div ref={ref} className="vd-chart" onMouseLeave={() => setHover(null)}
                onMouseMove={e => { const r = e.currentTarget.getBoundingClientRect(); setHover(Math.min(buckets.length - 1, Math.max(0, Math.round(((e.clientX - r.left) / r.width) * n)))); }}>
                <svg width={W} height={H} aria-label={`${METRICS.find(m => m.id === metric)?.label} over time`}>
                    <defs><linearGradient id="vda" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#C6F432" stopOpacity=".42" /><stop offset="1" stopColor="#2FB36B" stopOpacity="0" /></linearGradient></defs>
                    {[0.25, 0.5, 0.75, 1].map(f => <line key={f} x1="0" x2={W} y1={y((max / 1.12) * f)} y2={y((max / 1.12) * f)} stroke="rgba(255,255,255,.06)" />)}
                    {prevLine && <path d={prevLine} fill="none" stroke="rgba(255,255,255,.28)" strokeWidth="1.5" strokeDasharray="4 5" />}
                    {line && <path d={`${line} L${x(a.length - 1)},${H - bottom} L${x(0)},${H - bottom} Z`} fill="url(#vda)" />}
                    {line && <path d={line} fill="none" stroke="#C6F432" strokeWidth="2.5" />}
                    {hover !== null && <><line x1={x(hover)} x2={x(hover)} y1={top} y2={H - bottom} stroke="rgba(198,244,50,.35)" /><circle cx={x(hover)} cy={y(a[hover])} r="5" fill="#C6F432" stroke="#10140A" strokeWidth="2" /></>}
                    {buckets.map((bk, i) => bk.label && <text key={i} x={Math.min(W - 18, Math.max(18, x(i)))} y={H - 6} textAnchor="middle" fontSize="11" fill="rgba(255,255,255,.4)">{bk.label}</text>)}
                </svg>
                {hover !== null && (
                    <div className="vd-tip" style={{ left: Math.min(W - 150, Math.max(0, x(hover) - 75)) }}>
                        <span>{buckets[hover].long}</span>
                        <b>{fmt(a[hover])}</b>
                        <small>Previous: {fmt(b[hover])}</small>
                    </div>
                )}
            </div>
            <div className="vd-legend"><span><i style={{ background: '#C6F432' }} />This period</span><span><i className="is-dash" />Previous period</span></div>
        </div>
    );
};

const CourtShare: React.FC<{ courts: VenueCourt[]; cur: CourtSession[] }> = ({ courts, cur }) => {
    const rows = courts.map((c, i) => ({ c, color: COLORS[i % COLORS.length], mins: cur.filter(s => s.courtId === c.id).reduce((a, s) => a + sessionMinutes(s), 0) }));
    const total = rows.reduce((a, r) => a + r.mins, 0);
    const R = 60, C = 2 * Math.PI * R;
    let acc = 0;
    return (
        <div className="admx-card vd-c4">
            <div className="vd-head"><div><h3>Court share</h3><p>Hours played on each court</p></div></div>
            <div className="vd-donut">
                <svg viewBox="0 0 160 160" aria-hidden="true">
                    <circle cx="80" cy="80" r={R} fill="none" stroke="rgba(255,255,255,.06)" strokeWidth="22" />
                    {total > 0 && rows.map(r => {
                        const len = (r.mins / total) * C;
                        const el = <circle key={r.c.id} cx="80" cy="80" r={R} fill="none" stroke={r.color} strokeWidth="22" strokeDasharray={`${Math.max(0, len - 2)} ${C}`} strokeDashoffset={-acc} transform="rotate(-90 80 80)" />;
                        acc += len;
                        return el;
                    })}
                </svg>
                <div className="vd-donut__mid"><b>{fmtHours(total)}</b><span>played</span></div>
            </div>
            <div className="vd-share">
                {rows.map(r => (
                    <div key={r.c.id}><i style={{ background: r.color }} /><span>{r.c.courtName}</span><b>{total ? Math.round((r.mins / total) * 100) : 0}%</b><small>{fmtHours(r.mins)}</small></div>
                ))}
            </div>
        </div>
    );
};

/** Minutes in play by weekday and hour: when the venue is busy. */
const PeakTimes: React.FC<{ cur: CourtSession[] }> = ({ cur }) => {
    const grid = useMemo(() => {
        const g = Array.from({ length: 7 }, () => Array(24).fill(0) as number[]);
        for (const s of cur) {
            const end = s.startedAt + sessionMinutes(s) * 60000;
            let t = s.startedAt;
            while (t < end) {
                const d = new Date(t);
                const next = Math.min(end, new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours() + 1).getTime());
                g[(d.getDay() + 6) % 7][d.getHours()] += (next - t) / 60000;
                t = next;
            }
        }
        return g;
    }, [cur]);
    const used = grid.flatMap(r => r.map((v, h) => v > 0 ? h : -1)).filter(h => h >= 0);
    const first = Math.min(8, ...used), last = Math.max(23, ...used);
    const hours = Array.from({ length: last - first + 1 }, (_, i) => first + i);
    const max = Math.max(1, ...grid.flat());
    let best = { d: 0, h: 0, v: 0 };
    grid.forEach((r, d) => r.forEach((v, h) => { if (v > best.v) best = { d, h, v }; }));
    return (
        <div className="admx-card vd-c8">
            <div className="vd-head"><div><h3>Peak times</h3><p>{best.v ? <>Busiest slot: <b>{WEEKDAYS[best.d]} {hourLabel(best.h)}</b></> : 'When your courts are in play'}</p></div><Flame size={18} className="vd-accent" /></div>
            <div className="vd-heat" style={{ gridTemplateColumns: `36px repeat(${hours.length}, minmax(18px, 1fr))` }}>
                <span />
                {hours.map(h => <span key={h} className="vd-heat__h">{h % 2 === 0 ? hourLabel(h) : ''}</span>)}
                {grid.map((row, d) => (
                    <React.Fragment key={d}>
                        <span className="vd-heat__d">{WEEKDAYS[d]}</span>
                        {hours.map(h => {
                            const v = row[h];
                            return <i key={h} title={`${WEEKDAYS[d]} ${hourLabel(h)}: ${fmtHours(Math.round(v))} played`} style={{ background: v ? `rgba(198, 244, 50, ${0.12 + (v / max) * 0.88})` : 'rgba(255,255,255,.04)' }} />;
                        })}
                    </React.Fragment>
                ))}
            </div>
            <div className="vd-legend"><span>Less</span>{[0.15, 0.4, 0.65, 1].map(o => <i key={o} className="vd-sq" style={{ background: `rgba(198,244,50,${o})` }} />)}<span>More</span></div>
        </div>
    );
};

const LiveAndRecent: React.FC<{ live: CourtSession[]; cur: CourtSession[] }> = ({ live, cur }) => (
    <div className="admx-card vd-c4 vd-side">
        <div className="vd-head"><div><h3>Live now</h3><p>{live.length ? `${live.length} court${live.length === 1 ? '' : 's'} in play` : 'All courts are free'}</p></div><Radio size={18} className={live.length ? 'vd-accent vd-pulse' : 'vp-muted'} /></div>
        {live.map(s => (
            <div key={s.id} className="vd-live">
                <span className="vp-dot is-live" />
                <div><b>{s.courtName}</b><small>{s.players.map(p => p.name.split(' ')[0]).join(', ')}</small></div>
                <em>Game {s.games.length + (s.current ? 1 : 0)} · {fmtHours(sessionMinutes(s))}</em>
            </div>
        ))}
        <h3 className="vd-side__title">Recent bookings</h3>
        {cur.length === 0 ? <p className="vp-muted">No bookings in this period.</p> : (
            <ol className="vd-feed">
                {[...cur].sort((p, q) => q.startedAt - p.startedAt).slice(0, 6).map(s => (
                    <li key={s.id}>
                        <i />
                        <div><b>{s.courtName}</b> · {s.players.length} players · {s.games.length} game{s.games.length === 1 ? '' : 's'}<small>{ago(s.startedAt)} · {fmtHours(sessionMinutes(s))} by {s.hostName || s.players[0]?.name || 'a player'}</small></div>
                    </li>
                ))}
            </ol>
        )}
    </div>
);

const CourtsTable: React.FC<{ courts: VenueCourt[]; cur: CourtSession[]; prev: CourtSession[]; days: number; onCourt: (id: string) => void }> = ({ courts, cur, prev, days, onCourt }) => (
    <div className="admx-card vd-c7" style={{ overflowX: 'auto' }}>
        <div className="vd-head"><div><h3>Courts</h3><p>Tap a court for its games and players</p></div></div>
        {courts.length === 0 ? <p className="vp-muted">No courts yet. Add them from the Courts menu.</p> : (
            <table className="vp-table">
                <thead><tr><th>Court</th><th>Utilisation</th><th className="num">Hours</th><th className="num">Games</th><th className="num">Bookings</th><th className="num">Change</th></tr></thead>
                <tbody>{courts.map(c => {
                    const mine = cur.filter(s => s.courtId === c.id);
                    const st = statsOf(mine), was = statsOf(prev.filter(s => s.courtId === c.id));
                    const util = Math.min(100, (st.minutes / (OPEN_HOURS * 60 * days)) * 100);
                    const live = mine.some(s => isSessionActive(s));
                    const d = pct(st.minutes, was.minutes);
                    return (
                        <tr key={c.id} style={{ cursor: 'pointer' }} onClick={() => onCourt(c.id)}>
                            <td><span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}><span className={`vp-dot ${live ? 'is-live' : ''}`} /><b>{c.courtName}</b></span></td>
                            <td><div className="vd-bar"><i style={{ width: `${util}%` }} /></div><small className="vp-muted">{Math.round(util)}%</small></td>
                            <td className="num">{fmtHours(st.minutes)}</td><td className="num">{st.games}</td><td className="num">{st.sessions}</td>
                            <td className="num"><span className={`vd-chg ${d === null || d > 0 ? 'is-up' : d < 0 ? 'is-down' : ''}`}>{d === null ? 'New' : `${d > 0 ? '+' : ''}${d}%`}</span></td>
                        </tr>
                    );
                })}</tbody>
            </table>
        )}
    </div>
);

const TopPlayers: React.FC<{ cur: CourtSession[] }> = ({ cur }) => {
    const rows = useMemo(() => leaderboard(cur).slice(0, 6), [cur]);
    return (
        <div className="admx-card vd-c5">
            <div className="vd-head"><div><h3>Top players</h3><p>Most games won (players who gave an email)</p></div><Trophy size={18} className="vd-accent" /></div>
            {rows.length === 0 ? <p className="vp-muted">No ranked players in this period yet.</p> : (
                <div className="vd-players">
                    {rows.map((r, i) => {
                        const rate = Math.round((r.won / r.played) * 100);
                        return (
                            <div key={r.key}>
                                <span className={`vd-av ${i === 0 ? 'is-top' : ''}`}>{r.name.split(/\s+/).map(w => w[0]).slice(0, 2).join('').toUpperCase()}</span>
                                <div><b>{r.name}</b><small>{r.won} won of {r.played} · {r.sessions} visit{r.sessions === 1 ? '' : 's'}</small><div className="vd-bar vd-bar--thin"><i style={{ width: `${rate}%` }} /></div></div>
                                <em>{rate}%</em>
                            </div>
                        );
                    })}
                </div>
            )}
        </div>
    );
};

// ---------------------------------------------------------------- dashboard

export const VenueDashboard: React.FC<{
    venue: Venue; courts: VenueCourt[]; sessions: CourtSession[] | null; range: Range; filters: React.ReactNode; picked: string[]; onCourt: (id: string) => void;
}> = ({ venue, courts, sessions, range, filters, picked, onCourt }) => {
    const shown = picked.length ? courts.filter(c => picked.includes(c.id)) : courts;
    const scoped = useMemo(() => {
        if (!sessions) return null;
        const ids = new Set(shown.map(c => c.id));
        return picked.length ? sessions.filter(s => ids.has(s.courtId)) : sessions;
    }, [sessions, picked.join(), courts]); // eslint-disable-line react-hooks/exhaustive-deps
    const cur = useMemo(() => scoped?.filter(inRange(range)) || [], [scoped, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
    const prev = useMemo(() => scoped?.filter(inRange(prevOf(range))) || [], [scoped, range.from, range.to]); // eslint-disable-line react-hooks/exhaustive-deps
    const live = (scoped || []).filter(s => isSessionActive(s));

    const elapsedDays = Math.max(1, Math.ceil((Math.min(range.to, Date.now()) - range.from) / DAY));
    const fullDays = Math.max(1, Math.round((range.to - range.from) / DAY));
    const st = statsOf(cur), was = statsOf(prev);
    const nCourts = Math.max(1, shown.length);
    const util = (st.minutes / (nCourts * OPEN_HOURS * 60 * elapsedDays)) * 100;
    const utilPrev = (was.minutes / (nCourts * OPEN_HOURS * 60 * fullDays)) * 100;
    const ranked = new Set(cur.flatMap(s => s.playerKeys || [])).size;

    // Quick insights
    const byDay = Array(7).fill(0) as number[];
    cur.forEach(s => { byDay[(new Date(s.startedAt).getDay() + 6) % 7] += sessionMinutes(s); });
    const busiest = byDay.some(Boolean) ? WEEKDAYS[byDay.indexOf(Math.max(...byDay))] : '-';
    const golden = cur.length ? Math.round((cur.filter(s => s.goldenPoint).length / cur.length) * 100) : 0;
    const longest = cur.reduce((a, s) => Math.max(a, sessionMinutes(s)), 0);

    return (
        <div className="vd">
            <div className="adm-head" style={{ marginBottom: 0 }}>
                <div><span className="adm-eyebrow">{venue.city || 'Venue'}</span><h1 className="adm-title">{venue.name} <span>overview</span></h1></div>
            </div>
            {filters}
            {!scoped ? <div className="admx-card vp-muted">Loading stats…</div> : (
                <div className="vd-grid">
                    <Kpi label="Hours played" icon={<Clock size={16} />} value={fmtHours(st.minutes)} delta={pct(st.minutes, was.minutes)} />
                    <GaugeCard value={util} prev={utilPrev} />
                    <Kpi label="Games played" icon={<Zap size={16} />} value={st.games.toLocaleString()} delta={pct(st.games, was.games)} />
                    <Kpi label="Player visits" icon={<Users size={16} />} value={st.players.toLocaleString()} delta={pct(st.players, was.players)} foot={`${ranked} ranked players`} />

                    <div className="vd-c12 vd-strip">
                        <div><span>Bookings</span><b>{st.sessions}</b><Delta v={pct(st.sessions, was.sessions)} label="" /></div>
                        <div><span>Avg booking</span><b>{st.sessions ? fmtHours(Math.round(st.minutes / st.sessions)) : '-'}</b></div>
                        <div><span>Games per booking</span><b>{st.sessions ? (st.games / st.sessions).toFixed(1) : '-'}</b></div>
                        <div><span>Busiest day</span><b>{busiest}</b></div>
                        <div><span>Longest booking</span><b>{longest ? fmtHours(longest) : '-'}</b></div>
                        <div><span>Golden point</span><b>{cur.length ? `${golden}%` : '-'}</b></div>
                        <div><span>Hours per court a day</span><b>{fmtHours(Math.round(st.minutes / nCourts / elapsedDays))}</b></div>
                    </div>

                    <ActivityChart cur={cur} prev={prev} range={range} />
                    <CourtShare courts={shown} cur={cur} />
                    <PeakTimes cur={cur} />
                    <LiveAndRecent live={live} cur={cur} />
                    <CourtsTable courts={shown} cur={cur} prev={prev} days={elapsedDays} onCourt={onCourt} />
                    <TopPlayers cur={cur} />
                </div>
            )}
            <p className="vp-tip"><Timer size={12} /> Change compares with the same length of time just before the period you picked.</p>
        </div>
    );
};

export default VenueDashboard;
