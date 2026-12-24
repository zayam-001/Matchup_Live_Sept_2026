import React, { useEffect, useRef, useState } from "react";
import { isFipTournament } from '../lib/pointsSystems';
import { clockText, pointTag, restTimer } from '../lib/padelMoments';
import { gsap } from "gsap";
import styles from "./obs.module.css";
import { RankdLogo, isRankd } from "./RankdBrand";
import { Match, MatchStatus } from "../types";
import { useMatchResult } from "../hooks/useMatchResult";
import { useTournamentDoc } from "../hooks/useTournamentDoc";
import { fullSurname, surnamePair, teamPlayerNames } from "../lib/nameDisplay";
import { getActiveFormat, isPointsScoredFormat } from "../lib/teamAmericano";

/**
 * OBS Broadcast Stream Overlay
 * Renders real-time padel scorebugs, previous/active set scores, and match statistics for OBS.
 */

function getTeamDisplayName(
  teamId?: string,
  name?: string,
  playerNames?: string,
  teamObj?: any,
  tournament?: any,
  fallbackLabel: string = "TEAM"
): string {
  const tData = tournament?.teams?.find((t: any) => String(t.id) === String(teamId));
  // Organiser chose player names: show both partners' surnames.
  if (tournament?.nameDisplay === 'players') {
    const players = teamPlayerNames(tData || teamObj);
    if (players.length > 0) return surnamePair(players);
    const fromMatch = String(playerNames || '').split(/\s*(?:&|\/)\s*/).filter(Boolean);
    if (fromMatch.length > 0) return surnamePair(fromMatch);
  }
  if (tData?.name && tData.name.trim()) {
    return tData.name.trim();
  }
  if (teamObj?.name && teamObj.name.trim()) {
    return teamObj.name.trim();
  }
  if (name && name.trim()) {
    return name.trim();
  }
  if (tData?.player1?.name && tData?.player2?.name) {
    return `${tData.player1.name} / ${tData.player2.name}`;
  }
  if (tData?.player1?.name) {
    return tData.player1.name;
  }
  if (teamObj?.player1?.name && teamObj?.player2?.name) {
    return `${teamObj.player1.name} / ${teamObj.player2.name}`;
  }
  if (playerNames && playerNames.trim()) {
    return playerNames.trim();
  }
  return teamId ? fallbackLabel : "TBD";
}

/** FIP scorebug: one surname per player ("ALTHAGIB / ALSHAHRANI"), whatever the tournament's name setting. */
function fipTeamName(teamId?: string, playerNames?: string, teamObj?: any, tournament?: any): string | null {
  const tData = tournament?.teams?.find((t: any) => String(t.id) === String(teamId));
  const players = teamPlayerNames(tData || teamObj);
  if (players.length > 0) return surnamePair(players);
  const fromMatch = String(playerNames || '').split(/\s*(?:&|\/)\s*/).filter(Boolean);
  return fromMatch.length > 0 ? surnamePair(fromMatch) : null;
}

/** FIP scorebug: each player's full surname, in court order (player 1, player 2), so the server can be marked. */
function fipSurnames(teamId?: string, playerNames?: string, teamObj?: any, tournament?: any): string[] {
  const tData = tournament?.teams?.find((t: any) => String(t.id) === String(teamId)) || teamObj;
  const fromTeam = [tData?.player1, tData?.player2].map(fullSurname).filter(Boolean);
  if (fromTeam.length) return fromTeam;
  return String(playerNames || '').split(/\s*(?:&|\/)\s*/).filter(Boolean).map(n => fullSurname({ name: n })).filter(Boolean);
}

/** Flag image for the scorebug: a PNG from our own site (OBS browser sources render it reliably). */
const flagPng = (code: string) => `/flags/${code.toLowerCase()}.png`;

/** The pair's nation flags (one when both partners share a country). */
function teamFlags(teamId?: string, teamObj?: any, tournament?: any): string[] {
  const tData = tournament?.teams?.find((t: any) => String(t.id) === String(teamId)) || teamObj;
  return [...new Set([tData?.player1?.country, tData?.player2?.country].filter(Boolean).map((c: string) => c.toUpperCase()))];
}

export interface OBSDiagnosticsState {
  globalDocExists: boolean | null;
  obsIndexExists: boolean | null;
  subcollectionDocExists: boolean | null;
  tournamentDocExists: boolean | null;
  fallbackSearchRan: boolean;
  resolvedMatchId: string | null;
  resolvedTournamentId: string | null;
  matchFieldsCount: number;
  hasScore: boolean;
  hasTeams: boolean;
  missingFields: string[];
  cssConstraintsPassed: boolean;
  viewportWidth: number;
  viewportHeight: number;
  lastScoreUpdate: string | null;
}

export default function OBSOverlay({
  matchId,
  tournamentId: initialTournamentId,
}: {
  matchId: string;
  tournamentId?: string;
}) {
  const [tournamentId] = useState(initialTournamentId);
  const cardRef = useRef<HTMLDivElement>(null);
  const p1GameRef = useRef<HTMLDivElement>(null);
  const p2GameRef = useRef<HTMLDivElement>(null);
  const points1Ref = useRef<HTMLDivElement>(null);
  const points2Ref = useRef<HTMLDivElement>(null);
  const prevScoreRef = useRef<{
    p1Games: number;
    p2Games: number;
    p1Points: string;
    p2Points: string;
  }>({
    p1Games: 0,
    p2Games: 0,
    p1Points: "0",
    p2Points: "0",
  });

  const [showDebugPanel, setShowDebugPanel] = useState(false);
  const [diagnostics] = useState<OBSDiagnosticsState>({
    globalDocExists: null,
    obsIndexExists: null,
    subcollectionDocExists: null,
    tournamentDocExists: null,
    fallbackSearchRan: false,
    resolvedMatchId: matchId,
    resolvedTournamentId: initialTournamentId || null,
    matchFieldsCount: 0,
    hasScore: false,
    hasTeams: false,
    missingFields: [],
    cssConstraintsPassed: true,
    viewportWidth: window.innerWidth,
    viewportHeight: window.innerHeight,
    lastScoreUpdate: null,
  });

  const { matchData: liveMatch } = useMatchResult(matchId);
  const { tournament } = useTournamentDoc(tournamentId || null);
  const [match, setMatch] = useState<Match | null>(null);

  useEffect(() => {
    if (liveMatch) setMatch(liveMatch as Match);
  }, [liveMatch]);

  // One-second tick so a changeover / set-break countdown runs between score updates.
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const id = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(id); }, []);

  // Entrance animation
  useEffect(() => {
    if (!cardRef.current || !match) return;
    if (match.status !== MatchStatus.SCHEDULED) {
      gsap.fromTo(
        cardRef.current,
        { y: 30, opacity: 0 },
        { y: 0, opacity: 1, duration: 0.6, ease: "power3.out" }
      );
    }
  }, [match?.status]);

  // Animate game and points changes
  useEffect(() => {
    if (!match?.score) return;

    const current = {
      p1Games: match.score.p1Games ?? 0,
      p2Games: match.score.p2Games ?? 0,
      p1Points: match.score.p1Points || "0",
      p2Points: match.score.p2Points || "0",
    };

    const prev = prevScoreRef.current;

    if (current.p1Games !== prev.p1Games && p1GameRef.current) {
      gsap.fromTo(
        p1GameRef.current,
        { scale: 1.3, color: "#facc15" },
        { scale: 1, color: "#ffffff", duration: 0.35, ease: "back.out(2)", clearProps: "color" }
      );
    }

    if (current.p2Games !== prev.p2Games && p2GameRef.current) {
      gsap.fromTo(
        p2GameRef.current,
        { scale: 1.3, color: "#facc15" },
        { scale: 1, color: "#ffffff", duration: 0.35, ease: "back.out(2)", clearProps: "color" }
      );
    }

    if (current.p1Points !== prev.p1Points && points1Ref.current) {
      gsap.fromTo(
        points1Ref.current,
        { scale: 1.3, color: "#facc15" },
        { scale: 1, color: "#ffffff", duration: 0.3, ease: "back.out(2)", clearProps: "color" }
      );
    }

    if (current.p2Points !== prev.p2Points && points2Ref.current) {
      gsap.fromTo(
        points2Ref.current,
        { scale: 1.3, color: "#facc15" },
        { scale: 1, color: "#ffffff", duration: 0.3, ease: "back.out(2)", clearProps: "color" }
      );
    }

    prevScoreRef.current = current;
  }, [
    match?.score?.p1Games,
    match?.score?.p2Games,
    match?.score?.p1Points,
    match?.score?.p2Points,
  ]);

  if (!match) {
    return (
      <div className={styles.obsPage}>
        <div className="flex flex-col items-center justify-center min-h-screen text-white/70 font-mono p-6 text-center">
          <div className="flex items-center gap-3 mb-4">
            <div className="w-4 h-4 rounded-full bg-blue-500 animate-ping" />
            <span className="text-lg font-black uppercase tracking-widest text-blue-400">
              Connecting Stream Overlay...
            </span>
          </div>
          <p className="text-xs text-white/50 max-w-md mb-6">
            Listening for score updates for Match ID:{" "}
            <code className="bg-white/10 px-1.5 py-0.5 rounded text-white font-bold">
              {matchId}
            </code>
          </p>
        </div>
      </div>
    );
  }

  const rawOverlay = match?.activeOverlay;
  const validOverlays = ["scoreboard", "team_vs_team", "player_profiles", "winner_result"];
  const activeOverlay = rawOverlay && validOverlays.includes(rawOverlay) ? rawOverlay : "scoreboard";

  const fipNames = isFipTournament(tournament as any);
  const t1Formatted = (fipNames && fipTeamName(match.team1Id, match.team1PlayerNames, (match as any)?.team1, tournament)) || getTeamDisplayName(
    match.team1Id,
    match.team1Name,
    match.team1PlayerNames,
    (match as any)?.team1,
    tournament,
    "TEAM 1"
  );
  const t2Formatted = (fipNames && fipTeamName(match.team2Id, match.team2PlayerNames, (match as any)?.team2, tournament)) || getTeamDisplayName(
    match.team2Id,
    match.team2Name,
    match.team2PlayerNames,
    (match as any)?.team2,
    tournament,
    "TEAM 2"
  );

  const isMatchCompleted =
    match.status === MatchStatus.COMPLETED ||
    String(match.status).toUpperCase() === "COMPLETED" ||
    Boolean(match.winnerTeamId) ||
    ((match.score?.p1Sets ?? 0) >= 2 || (match.score?.p2Sets ?? 0) >= 2);

  const isSetCompleted = Boolean(match.score?._isSetCompleted);

  // Server detection: ensure yellow ball 🟡 is active and visible only during active play
  const rawServer = String(match.score?.server || "").toLowerCase();
  const isT1Serving =
    rawServer === "p1" ||
    rawServer === "p2" ||
    rawServer === "team1" ||
    rawServer === "t1" ||
    rawServer === "1";
  const isT2Serving =
    rawServer === "p3" ||
    rawServer === "p4" ||
    rawServer === "team2" ||
    rawServer === "t2" ||
    rawServer === "2";

  // If server is not explicitly marked on Team 1, default to Team 2 only while match is actively in progress
  const showT1Ball = !isMatchCompleted && isT1Serving;
  const showT2Ball =
    !isMatchCompleted &&
    (isT2Serving || (!isT1Serving && match.status === MatchStatus.IN_PROGRESS));

  // Which player of the serving pair is serving: p1/p3 are each pair's player 1, p2/p4 their player 2.
  const servingIndex = rawServer === "p1" || rawServer === "p3" ? 0 : rawServer === "p2" || rawServer === "p4" ? 1 : null;

  const p1SetScores = match.score?.p1SetScores || [];
  const p2SetScores = match.score?.p2SetScores || [];
  const completedSetsCount = Math.min(p1SetScores.length, p2SetScores.length);

  const completedSets = [];
  for (let i = 0; i < completedSetsCount; i++) {
    completedSets.push({
      t1: p1SetScores[i],
      t2: p2SetScores[i],
    });
  }

  // Fallback: If match is marked completed but set scores array was empty, use game scores as the single completed set
  if (
    isMatchCompleted &&
    completedSets.length === 0 &&
    (match.score?.p1Games !== undefined || match.score?.p2Games !== undefined)
  ) {
    completedSets.push({
      t1: match.score.p1Games ?? 0,
      t2: match.score.p2Games ?? 0,
    });
  }

  // Active set box and points column should only show when a set is actively being played and match is not over
  // A match that hasn't started shows no set at all (FIP: sets not yet started are never displayed).
  const notStarted = String(match.status || '').toUpperCase() === 'SCHEDULED' && !(match.score?.history?.length) && !p1SetScores.length;
  const hasActiveSet = !isMatchCompleted && !isSetCompleted && !notStarted;

  // Americano formats are one running points total: show a single score box.
  const isPointsMatch = isPointsScoredFormat(getActiveFormat(tournament as any, match.categoryId));
  // FIP-ranked padel events get the FIP scorebug: navy panel, labelled set columns, blue points column.
  const isFip = isFipTournament(tournament as any);
  const themeClass = tournament?.broadcastTheme === 'sofcom' ? styles.themeSofcom
    : tournament?.broadcastTheme === 'pinktober' ? styles.themePinktober : isRankd(tournament) ? styles.themeRankd : isFip ? styles.themeFip : '';
  // Star point (golden point at deuce), shown on broadcast as "★ STAR POINT".
  const isStarPoint = Boolean((match.score as any)?.goldenPoint);

  const p1Games = match.score?.p1Games ?? 0;
  const p2Games = match.score?.p2Games ?? 0;
  const p1Points = match.score?.p1Points ?? "0";
  const p2Points = match.score?.p2Points ?? "0";
  // FIP broadcast moments: SET / MATCH / BREAK POINT above the scores, changeover and set-break timers below.
  const moment = isFip && hasActiveSet && !isPointsMatch ? pointTag(match.score as any, isT1Serving ? 'A' : isT2Serving ? 'B' : null) : null;
  const rest = isFip && !isMatchCompleted && !isPointsMatch ? restTimer(match.score as any, now, match.id) : null;

  return (
    <div className={styles.obsPage}>
      {showDebugPanel && (
        <div className="absolute top-2 right-2 z-[9999] bg-black/80 border border-white/20 rounded-lg p-2 text-[10px] font-mono text-white flex items-center gap-3 backdrop-blur-md shadow-lg">
          <span className="text-emerald-400 font-bold">● LIVE OBS REALTIME</span>
          <span>Match: {matchId}</span>
          <span>Status: {match.status}</span>
          <span>Updated: {diagnostics.lastScoreUpdate || "Just now"}</span>
          <button
            onClick={() => setShowDebugPanel(false)}
            className="text-white/50 hover:text-white ml-2 uppercase font-bold"
          >
            ✕
          </button>
        </div>
      )}

      {/* Primary Scoreboard Scorebug */}
      {activeOverlay === "scoreboard" && (
        <div className={`${styles.obsCard} ${themeClass}`} ref={cardRef}>
          {moment && <div className={styles.momentTag}>{moment}</div>}
          {rest && <div className={styles.restBar}>{rest.label} <b>{clockText(rest.secondsLeft)}</b></div>}
          {isRankd(tournament) && <div className={styles.rankdTile}><RankdLogo /></div>}
          {/* Left Column: Team 1 & Team 2 Names + Server Indicator */}
          <div className={styles.obsLeftCol}>
            {/* Row 1: Team 1 */}
            <div className={styles.obsRow}>
              {isFip && teamFlags(match.team1Id, (match as any)?.team1, tournament).map(c => <img key={c} className={styles.obsFlag} src={flagPng(c)} alt={c} />)}
              {isFip ? (
                <span className={styles.obsPlayerName}>
                  {fipSurnames(match.team1Id, match.team1PlayerNames, (match as any)?.team1, tournament).map((n, i, all) => (
                    <React.Fragment key={i}>
                      <span className={showT1Ball && servingIndex === i ? styles.fipServer : undefined}>{n}</span>
                      {i < all.length - 1 && ' / '}
                    </React.Fragment>
                  ))}
                </span>
              ) : <span className={styles.obsPlayerName}>{t1Formatted}</span>}
              {showT1Ball && !(isFip && servingIndex !== null) ? (
                <div className={styles.servingBall} title="Serving" />
              ) : (
                <div className={styles.servingBallPlaceholder} />
              )}
            </div>

            {/* Horizontal line between rows */}
            <div className={styles.obsDivider} />

            {/* Row 2: Team 2 */}
            <div className={styles.obsRow}>
              {isFip && teamFlags(match.team2Id, (match as any)?.team2, tournament).map(c => <img key={c} className={styles.obsFlag} src={flagPng(c)} alt={c} />)}
              {isFip ? (
                <span className={styles.obsPlayerName}>
                  {fipSurnames(match.team2Id, match.team2PlayerNames, (match as any)?.team2, tournament).map((n, i, all) => (
                    <React.Fragment key={i}>
                      <span className={showT2Ball && servingIndex === i ? styles.fipServer : undefined}>{n}</span>
                      {i < all.length - 1 && ' / '}
                    </React.Fragment>
                  ))}
                </span>
              ) : <span className={styles.obsPlayerName}>{t2Formatted}</span>}
              {showT2Ball && !(isFip && servingIndex !== null) ? (
                <div className={styles.servingBall} title="Serving" />
              ) : (
                <div className={styles.servingBallPlaceholder} />
              )}
            </div>
          </div>

          {/* Scores Section */}
          <div className={styles.obsScoresSection}>
            {/* Completed / Previous Sets */}
            {completedSets.map((set, idx) => (
              <div key={idx} className={styles.obsSetCol}>
                {isFip && <span className={styles.colLabel}>S{idx + 1}</span>}
                <div className={styles.obsSetNum}>{set.t1}</div>
                <div className={styles.scoreRowDivider} />
                <div className={styles.obsSetNum}>{set.t2}</div>
              </div>
            ))}

            {/* Active Set Games (White Outlined Box) - only shown for current in-progress set */}
            {hasActiveSet && (
              <div className={styles.activeGameBox}>
                {isFip && <span className={styles.colLabel}>S{completedSets.length + 1}</span>}
                <div className={styles.activeGameNum} ref={p1GameRef}>
                  {p1Games}
                </div>
                <div className={styles.activeGameDivider} />
                <div className={styles.activeGameNum} ref={p2GameRef}>
                  {p2Games}
                </div>
              </div>
            )}

            {/* Points Column - only shown during active set play (not for Americano: the box above already is the points) */}
            {hasActiveSet && !isPointsMatch && (
              <div className={styles.pointsCol}>
                {/* Star point: the SP marker takes the column label's place, inside the box. */}
                {isStarPoint
                  ? <span className={`${styles.colLabel} ${styles.spBadge}`} title="Star point">SP</span>
                  : isFip && <span className={`${styles.colLabel} ${styles.colLabelPoints}`}>Score</span>}
                <div className={styles.pointsNum} ref={points1Ref}>
                  {p1Points}
                </div>
                <div className={styles.pointsDivider} />
                <div className={styles.pointsNum} ref={points2Ref}>
                  {p2Points}
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {activeOverlay === "team_vs_team" && (
        <div className="absolute inset-0 flex items-center justify-center p-8 bg-black/80 backdrop-blur-md z-50">
          <div className="text-center w-full max-w-4xl">
            <div className="flex items-center justify-between mt-12 bg-white/5 border border-white/10 rounded-3xl p-12">
              <div className="flex-1 text-center">
                <div className="text-5xl font-black text-white tracking-widest">
                  {t1Formatted}
                </div>
                <div className="text-xl text-content-muted mt-2 font-mono uppercase">
                  Team 1
                </div>
              </div>
              <div className="text-3xl font-black text-white/40 italic px-8">
                VS
              </div>
              <div className="flex-1 text-center">
                <div className="text-5xl font-black text-white tracking-widest">
                  {t2Formatted}
                </div>
                <div className="text-xl text-content-muted mt-2 font-mono uppercase">
                  Team 2
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {activeOverlay === "player_profiles" && (
        <div className="absolute inset-0 flex items-center justify-center p-8 bg-black/80 backdrop-blur-md z-50">
          <div className="w-full max-w-6xl">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-6">
              {[
                ...(match?.team1PlayerNames?.split(" & ") || ["P1", "P2"]),
                ...(match?.team2PlayerNames?.split(" & ") || ["P3", "P4"]),
              ].map((p, i) => (
                <div
                  key={i}
                  className="bg-white/5 border border-white/10 rounded-2xl p-6 text-center flex flex-col items-center"
                >
                  <div className="w-24 h-24 rounded-full bg-white/10 flex items-center justify-center mb-4"></div>
                  <div className="text-xl font-black text-white uppercase tracking-wider">
                    {p.trim()}
                  </div>
                  <div className="text-sm font-mono text-content-muted mt-2">
                    Win %: 0.00
                  </div>
                  <div className="text-xs font-bold text-brand uppercase mt-1">
                    Category: Pro
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {activeOverlay === "winner_result" && (
        <div className="absolute inset-0 flex items-center justify-center bg-black z-50 p-4">
          <div className="w-[450px] aspect-[9/20] bg-surface-ground border border-white/10 rounded-[40px] p-8 flex flex-col items-center justify-center relative overflow-hidden">
            <div className="absolute inset-0 bg-brand/20 blur-[100px] pointer-events-none rounded-full scale-150"></div>
            <div className="w-full space-y-6 z-10">
              <div
                className={`p-6 rounded-2xl border flex flex-col items-center ${
                  match?.winnerTeamId === match?.team1Id
                    ? "bg-brand/20 border-brand"
                    : "bg-white/5 border-white/10"
                }`}
              >
                <span className="text-3xl font-black text-white text-center uppercase tracking-wider">
                  {t1Formatted}
                </span>
                {match?.winnerTeamId === match?.team1Id && (
                  <span className="text-sm text-brand font-bold uppercase mt-2">
                    Winner
                  </span>
                )}
              </div>
              <div className="text-center font-black text-white/30 italic">
                VS
              </div>
              <div
                className={`p-6 rounded-2xl border flex flex-col items-center ${
                  match?.winnerTeamId === match?.team2Id
                    ? "bg-brand/20 border-brand"
                    : "bg-white/5 border-white/10"
                }`}
              >
                <span className="text-3xl font-black text-white text-center uppercase tracking-wider">
                  {t2Formatted}
                </span>
                {match?.winnerTeamId === match?.team2Id && (
                  <span className="text-sm text-brand font-bold uppercase mt-2">
                    Winner
                  </span>
                )}
              </div>
            </div>

            <div className="mt-12 flex gap-4 z-10 font-mono text-xl">
              {completedSets.map((s, i) => (
                <div
                  key={i}
                  className="flex flex-col items-center bg-black/50 rounded-lg p-3 border border-white/5"
                >
                  <span
                    className={`font-bold ${
                      s.t1 > s.t2 ? "text-white" : "text-content-muted"
                    }`}
                  >
                    {s.t1}
                  </span>
                  <div className="w-4 h-[1px] bg-white/10 my-1"></div>
                  <span
                    className={`font-bold ${
                      s.t2 > s.t1 ? "text-white" : "text-content-muted"
                    }`}
                  >
                    {s.t2}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
