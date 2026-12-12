import React, { useState, useEffect, useRef } from 'react';
import { collection, getDocs, collectionGroup, getCountFromServer, query, where } from 'firebase/firestore';
import { db } from '../services/storage';
import { computeGlobalLeaderboard } from '../lib/globalLeaderboard';

// Internal QA/dev tournaments (created for testing, not real client events)
// polluted these stats - e.g. one QA run alone added a fully-scheduled
// 8-team tournament to the public "tournaments hosted" count. Filtering by
// name/organizer keeps the platform's public numbers honest without needing
// to delete the underlying test data.
export const isTestTournament = (data: any): boolean => {
    const name = String(data?.name || '').trim().toLowerCase();
    const organizerEmail = String(data?.organizerEmail || '').trim().toLowerCase();
    if (organizerEmail.includes('qa-test') || organizerEmail.includes('@example.com')) return true;
    if (/^(qa\b|test\b|test\d|test-)/i.test(name)) return true;
    return false;
};

// Bulk-seeded placeholder accounts (name literally "Player 123") from early
// development/demo data - these aren't real signups and shouldn't count
// toward a public "active players" number.
const isPlaceholderPlayer = (data: any): boolean => {
    const name = String(data?.name || data?.playerName || '').trim();
    return /^Player \d+$/i.test(name);
};

export const usePlatformStats = () => {
    const [stats, setStats] = useState({
        activePlayers: 0,
        matchesLive: 0,
        tournamentsHosted: 0,
        rankingsUpdated: 0,
        totalMatchesPlayed: 0,
        activeClubs: 0,
        monthlyTournaments: 0,
        userGrowth: 0
    });

    useEffect(() => {
        let mounted = true;
        if (!db) return;
        const set = (patch: Partial<typeof stats>) => { if (mounted) setStats(prev => ({ ...prev, ...patch })); };

        // Match counts are counted on the server: this used to stream every match document of every
        // tournament into each visitor's browser just to show two numbers.
        const matches = collectionGroup(db, 'matches');
        const countWhere = async (statuses: string[]) => {
            const snap = await getCountFromServer(query(matches, where('status', 'in', statuses)));
            return snap.data().count;
        };
        Promise.all([countWhere(['COMPLETED', 'FINISHED']), countWhere(['IN_PROGRESS', 'live'])])
            .then(([totalMatchesPlayed, matchesLive]) => set({ totalMatchesPlayed, matchesLive }))
            .catch(async () => {
                // Until the collection-group status index is deployed: read the matches once.
                const snap = await getDocs(matches);
                const st = (m: any) => String(m.data().status || '');
                set({
                    totalMatchesPlayed: snap.docs.filter(m => ['COMPLETED', 'FINISHED'].includes(st(m).toUpperCase())).length,
                    matchesLive: snap.docs.filter(m => ['IN_PROGRESS', 'live'].includes(st(m))).length,
                });
            })
            .catch(e => console.error('Error counting matches', e));

        const fetchStats = async () => {
            try {
                const now = new Date();
                const oneMonthAgo = new Date();
                oneMonthAgo.setMonth(now.getMonth() - 1);

                // One read of the tournaments for every tournament-based number (was three).
                const tSnap = await getDocs(collection(db, 'tournaments'));
                const real = tSnap.docs.filter(d => !isTestTournament(d.data()));
                const clubs = new Set<string>();
                let monthlyT = 0;
                for (const doc of real) {
                    const data = doc.data();
                    if (data.venue) clubs.add(data.venue);
                    if (!data.createdAt || new Date(data.createdAt) > oneMonthAgo) monthlyT++;
                }
                set({
                    tournamentsHosted: real.length,
                    activePlayers: computeGlobalLeaderboard(real.map(d => ({ id: d.id, ...d.data() } as any))).length,
                    activeClubs: clubs.size,
                    monthlyTournaments: monthlyT,
                });

                // Growth over the trailing 30 days vs. the 30 days before, from real signups.
                const playersSnap = await getDocs(collection(db, 'onboardedPlayers'));
                const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);
                let recentCount = 0;
                let priorCount = 0;
                for (const doc of playersSnap.docs) {
                    const data = doc.data();
                    if (isPlaceholderPlayer(data)) continue;
                    const onboardedAt = data.onboardedAt ? new Date(data.onboardedAt) : null;
                    if (!onboardedAt || isNaN(onboardedAt.getTime())) continue;
                    if (onboardedAt > oneMonthAgo) recentCount++;
                    else if (onboardedAt > sixtyDaysAgo) priorCount++;
                }
                set({
                    userGrowth: priorCount > 0
                        ? Math.round(((recentCount - priorCount) / priorCount) * 100)
                        : (recentCount > 0 ? 100 : 0),
                });
            } catch (e) {
                console.error("Error fetching stats", e);
            }
        };

        fetchStats();
        return () => { mounted = false; };
    }, []);
    
    return stats;
};

export const AnimatedCounter: React.FC<{ value: number; prefix?: string; suffix?: string; format?: boolean }> = ({ value, prefix = '', suffix = '', format = false }) => {
    const [count, setCount] = useState(0);
    const [animated, setAnimated] = useState(false);
    const ref = useRef<HTMLElement>(null);
    
    useEffect(() => {
        const observer = new IntersectionObserver((entries) => {
            if (entries[0].isIntersecting && !animated) {
                setAnimated(true);
            }
        }, { threshold: 0.22 });
        
        if (ref.current) observer.observe(ref.current);
        return () => observer.disconnect();
    }, [animated]);

    useEffect(() => {
        if (!animated) return;
        let startTime: number | null = null;
        const duration = 1250;
        let rafId: number;

        const tick = (now: number) => {
            if (!startTime) startTime = now;
            const p = Math.min((now - startTime) / duration, 1);
            const eased = 1 - Math.pow(1 - p, 3);
            setCount(Math.round(value * eased));
            if (p < 1) {
                rafId = requestAnimationFrame(tick);
            } else {
                setCount(value);
            }
        };
        rafId = requestAnimationFrame(tick);
        return () => cancelAnimationFrame(rafId);
    }, [animated, value]);

    const displayValue = format ? count.toLocaleString() : (value >= 1000 ? (count / 1000).toFixed(1) + 'K' : count);
    
    return <strong ref={ref}>{prefix}{displayValue}{suffix}</strong>;
};
