import React, { useState, useRef, useEffect } from 'react';
import { subscribeToTournaments, subscribeToTournament, registerTeam, getPlayerSquads, uploadSystemImage } from '../services/storage';
import { toast } from './Toast';
import { Tournament, Sponsor, SponsorTier, Squad } from '../types';
import { User, Phone, Mail, Users, CheckCircle, Camera, MapPin, AlertCircle, Plus, Search, Calendar, Trophy, Clock, ArrowRight, ArrowLeft, Ticket, Swords, IdCard } from 'lucide-react';
import { Avatar } from './ui/Avatar';
import './register.css';
import { useAuth } from '../hooks/useAuth';
import { CountrySelect } from './CountrySelect';
import { RankdArt, RankdLogo, isRankd } from './RankdBrand';
import { formatLabel, getActiveFormat, isTeamAmericanoFormat } from '../lib/teamAmericano';

export const RegistrationForm: React.FC<{ initialTournamentId?: string }> = ({ initialTournamentId }) => {
  const { user: currentPlayer, loading: authLoading } = useAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [listLoaded, setListLoaded] = useState(false);
  const [selectedTournamentId, setSelectedTournamentId] = useState<string | null>(null);
  const [selectedTournament, setSelectedTournament] = useState<Tournament | null>(null);
  const [selectedCategoryId, setSelectedCategoryId] = useState<string | null>(null);
  const [submitted, setSubmitted] = useState(false);
  const [loading, setLoading] = useState(false);
  const [squads, setSquads] = useState<Squad[]>([]);
  const [selectedSquadId, setSelectedSquadId] = useState<string | null>(null);
  const [isRegisteringForSomeoneElse, setIsRegisteringForSomeoneElse] = useState(false);

  const [formData, setFormData] = useState({
    teamName: '',
    p1Name: '', p1Phone: '', p1Email: '', p1Photo: '', p1Cnic: '', p1Country: '',
    p2Name: '', p2Phone: '', p2Email: '', p2Photo: '', p2Cnic: '', p2Country: ''
  });

  const p1FileInputRef = useRef<HTMLInputElement>(null);
  const p2FileInputRef = useRef<HTMLInputElement>(null);

  // Going from #register/<slug> back to #register keeps this component mounted,
  // so drop the open tournament when the link no longer names one.
  const prevInitialId = useRef(initialTournamentId);
  useEffect(() => {
    if (prevInitialId.current && !initialTournamentId) {
      setSelectedCategoryId(null);
      setSelectedTournamentId(null);
      setSelectedTournament(null);
      setSubmitted(false);
    }
    prevInitialId.current = initialTournamentId;
  }, [initialTournamentId]);

  useEffect(() => {
    if (currentPlayer && !isRegisteringForSomeoneElse) {
        setSquads(getPlayerSquads(currentPlayer.id));
        setFormData(prev => ({
            ...prev,
            p1Name: currentPlayer.fullName || currentPlayer.name || '',
            p1Phone: currentPlayer.phone || '',
            p1Email: currentPlayer.email || '',
            p1Photo: currentPlayer.photoUrl || ''
        }));
        
        const pendingTournamentId = sessionStorage.getItem('postAuthTournamentId');
        const finalTournamentId = initialTournamentId || pendingTournamentId;
        if (finalTournamentId) {
            setSelectedTournamentId(finalTournamentId);
            sessionStorage.removeItem('postAuthTournamentId');
        }
    } else if (isRegisteringForSomeoneElse) {
        setFormData(prev => ({
            ...prev,
            p1Name: '',
            p1Phone: '',
            p1Email: '',
            p1Photo: ''
        }));
    }

    // Fetches the list (lightweight, no sponsors)
    const unsubscribe = subscribeToTournaments((data) => {
        setTournaments(data);
        setListLoaded(true);
        if (initialTournamentId) {
            setSelectedTournamentId(initialTournamentId);
        }
    });
    return () => unsubscribe();
  }, [currentPlayer, isRegisteringForSomeoneElse, initialTournamentId]);

  const handleSelectSquad = (squad: Squad) => {
      setSelectedSquadId(squad.id);
      setFormData(prev => ({
          ...prev,
          teamName: squad.name,
          p2Name: squad.partner.name,
          p2Phone: squad.partner.phone,
          p2Email: squad.partner.email,
          p2Photo: squad.partner.photoUrl || ''
      }));
  };

  const handleClearSquad = () => {
      setSelectedSquadId(null);
      setFormData(prev => ({
          ...prev,
          teamName: '',
          p2Name: '',
          p2Phone: '',
          p2Email: '',
          p2Photo: ''
      }));
  };

  useEffect(() => {
    // When ID selected, fetch full details including sponsors subcollection
    if (selectedTournamentId) {
        // Resolve slug if needed
        let resolvedId = selectedTournamentId;
        if (tournaments.length > 0) {
            const t = tournaments.find(x => x.id === selectedTournamentId || (x.slug && x.slug === selectedTournamentId) || x.name === selectedTournamentId);
            if (t) resolvedId = t.id;
        }

        const unsubscribe = subscribeToTournament(resolvedId, (data) => setSelectedTournament(data));
        return () => unsubscribe();
    } else {
        setSelectedTournament(null);
    }
  }, [selectedTournamentId, tournaments]);

  // Helper to compress and convert image to base64
  const handleImageChange = async (e: React.ChangeEvent<HTMLInputElement>, player: 'p1' | 'p2') => {
    if (e.target.files && e.target.files[0]) {
        try {
            const url = await uploadSystemImage('registrationPhotos', e.target.files[0]);
            if (player === 'p1') setFormData(prev => ({ ...prev, p1Photo: url }));
            else setFormData(prev => ({ ...prev, p2Photo: url }));
        } catch (error) {
            console.error("Upload error:", error);
            toast.error("Failed to upload image.");
        }
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedTournament) return;
    setLoading(true);
    
    const currentCategory = selectedTournament.categories?.find(c => c.id === selectedCategoryId);
    const isAmericanoMode = selectedTournament.format === 'AMERICANO' || 
                           selectedTournament.format === 'MEXICANO' || 
                           currentCategory?.format === 'AMERICANO' || 
                           currentCategory?.format === 'MEXICANO';

    const askCountry = !!selectedTournament.showNationFlags;
    if (askCountry && (!formData.p1Country || (!isAmericanoMode && !formData.p2Country))) {
        toast.error("Country required", "Please select the country for each player.");
        setLoading(false);
        return;
    }

    // Team Americano: a team is exactly two different players; the team name is optional.
    const isTeamAmericano = isTeamAmericanoFormat(getActiveFormat(selectedTournament, selectedCategoryId));
    const same = (a?: string, b?: string) => !!a && !!b && a.trim().toLowerCase() === b.trim().toLowerCase();
    if (isTeamAmericano && (same(formData.p1Email, formData.p2Email) || same(formData.p1Phone, formData.p2Phone))) {
        toast.error("Two different players needed", "Player 1 and Player 2 can't share the same email or phone number.");
        setLoading(false);
        return;
    }
    const teamName = formData.teamName?.trim() || (isTeamAmericano ? `${formData.p1Name.trim()} & ${formData.p2Name.trim()}` : formData.teamName);
    
    try {
        await registerTeam(selectedTournament.id, {
            name: isAmericanoMode ? formData.p1Name : teamName,
            categoryId: selectedCategoryId || undefined,
            registeredBy: isRegisteringForSomeoneElse ? currentPlayer?.id : undefined,
            player1: { 
                id: isRegisteringForSomeoneElse ? undefined : currentPlayer?.id,
                name: formData.p1Name, 
                phone: formData.p1Phone, 
                email: formData.p1Email,
                cnic: formData.p1Cnic, 
                verified: !isRegisteringForSomeoneElse && !!currentPlayer,
                photoUrl: formData.p1Photo,
                ...(askCountry ? { country: formData.p1Country } : {})
            },
            player2: isAmericanoMode ? { name: 'N/A', phone: '0', email: 'none@none', verified: false } : { 
                name: formData.p2Name, 
                phone: formData.p2Phone, 
                email: formData.p2Email, 
                cnic: formData.p2Cnic,
                verified: false,
                photoUrl: formData.p2Photo,
                ...(askCountry ? { country: formData.p2Country } : {})
            }
        });
        setSubmitted(true);
    } catch (err: any) {
        console.error(err);
        toast.error("Couldn't register your team", err?.message || "Please check your details and try again.");
    }
    setLoading(false);
  };

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCity, setSelectedCity] = useState('All Cities');
  const [selectedSport, setSelectedSport] = useState('All Sports');

  // Extract unique cities and sports for filters
  const cities = ['All Cities', ...Array.from(new Set(tournaments.map(t => t.city || 'Karachi')))];
  const sports = ['All Sports', ...Array.from(new Set(tournaments.map(t => t.sport || 'Padel')))];

  const filteredTournaments = tournaments.filter(t => {
      const matchesSearch = t.name.toLowerCase().includes(searchQuery.toLowerCase()) || 
                            (t.venue || '').toLowerCase().includes(searchQuery.toLowerCase());
      const matchesCity = selectedCity === 'All Cities' || (t.city || 'Karachi') === selectedCity;
      const matchesSport = selectedSport === 'All Sports' || (t.sport || 'Padel') === selectedSport;
      return matchesSearch && matchesCity && matchesSport;
  });

  const money = (n: number | string | undefined, cur?: string) => {
      if (n === undefined || n === null || n === '') return 'TBA';
      const v = Number(n);
      return isNaN(v) ? 'TBA' : v === 0 ? 'Free' : `${cur || 'PKR'} ${v.toLocaleString('en-PK')}`;
  };
  // Open events first; finished ones go to a "Past tournaments" list with no Register button.
  const isPast = (t: Tournament) => t.status === 'COMPLETED' || t.status === 'RETIRED';
  const visible = filteredTournaments.filter(t => t.status !== 'DRAFT');
  const openEvents = visible.filter(t => !isPast(t));
  const pastEvents = visible.filter(isPast);
  const fmtDate = (d?: string) => {
      if (!d) return '';
      const x = new Date(d);
      return isNaN(x.getTime()) ? '' : x.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
  };
  const dateRange = (t: Tournament) => {
      const s = fmtDate(t.startDate), e = fmtDate(t.endDate);
      return s && e && s !== e ? `${s} – ${e}` : s;
  };
  const goToList = () => {
      setSelectedCategoryId(null);
      setSelectedTournamentId(null);
      setSelectedTournament(null);
      if (window.location.hash !== '#register') window.location.hash = 'register';
  };
  const Chevron = () => (
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
  );

  if (!selectedTournamentId || !selectedTournament) {
      const waiting = !!selectedTournamentId;
      return (
        <div className="rg">
          <div className="rg-page">
              <header className="rg-head">
                  <span className="rg-eyebrow"><span className="rg-dot" /> Registrations open</span>
                  <h1 className="rg-title">Find your next<br /><span>tournament.</span></h1>
                  <p className="rg-lede">Pick an event, add your partner and lock in your spot. Your registration goes straight to the organiser for approval.</p>
              </header>

              <div className="rg-filters">
                  <label className="rg-search">
                      <Search size={18} />
                      <input
                          type="text"
                          placeholder="Search tournaments or venues"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                      />
                  </label>
                  <div className="rg-select">
                      <select aria-label="City" value={selectedCity} onChange={(e) => setSelectedCity(e.target.value)}>
                          {cities.map(city => <option key={city} value={city}>{city}</option>)}
                      </select>
                      <Chevron />
                  </div>
                  <div className="rg-select">
                      <select aria-label="Sport" value={selectedSport} onChange={(e) => setSelectedSport(e.target.value)}>
                          {sports.map(sport => <option key={sport} value={sport}>{sport}</option>)}
                      </select>
                      <Chevron />
                  </div>
              </div>

              {(() => {
                  const card = (t: Tournament, i: number, past: boolean) => (
                      <div
                        key={t.id}
                        role="button"
                        tabIndex={0}
                        className={`rg-event ${past ? 'is-past' : ''}`}
                        style={{ animationDelay: `${Math.min(i, 8) * 60}ms` }}
                        onClick={() => {
                          const targetId = t.slug || t.id;
                          if (past || t.registrationClosed) { window.location.hash = `tournament/${targetId}`; return; }
                          if (!currentPlayer) {
                            sessionStorage.setItem('postAuthRedirect', `register/${targetId}`);
                            sessionStorage.setItem('postAuthTournamentId', targetId);
                            window.location.hash = 'auth';
                          } else {
                            window.location.hash = `register/${targetId}`;
                          }
                        }}
                        onKeyDown={(e) => { if (e.key === 'Enter') (e.currentTarget as HTMLElement).click(); }}
                      >
                          <div className="rg-event__media">
                              {t.bannerUrl && <img src={t.bannerUrl} alt="" loading="lazy" />}
                              <div className="rg-event__tags">
                                  {past && <span className="rg-pill rg-pill--muted">Finished</span>}
                                  {!past && t.registrationClosed && <span className="rg-pill rg-pill--muted">Registration closed</span>}
                                  <span className="rg-pill">{t.sport || 'Padel'}</span>
                                  {t.skillLevel && <span className="rg-pill">{t.skillLevel}</span>}
                                  {t.isMultiCategory && <span className="rg-pill rg-pill--hot">{t.categories?.length || 0} categories</span>}
                              </div>
                          </div>
                          <div className="rg-event__body">
                              <div className="rg-event__name">{t.name}</div>
                              <div className="rg-meta">
                                  <span><MapPin size={14} /> {t.venue || 'Venue TBD'} · {t.city || 'Karachi'}</span>
                                  {dateRange(t) && <span><Calendar size={14} /> {dateRange(t)}</span>}
                                  {!past && !t.registrationClosed && fmtDate(t.registrationDeadline) && <span><Clock size={14} /> Register by {fmtDate(t.registrationDeadline)}</span>}
                              </div>
                          </div>
                          <div className="rg-event__foot">
                              <div className="rg-fee">
                                  {t.isMultiCategory ? (
                                      <><small>Categories</small><b>{t.categories?.length || 0} to choose</b></>
                                  ) : (
                                      <><small>Entry fee</small><b>{money(t.entryFee, t.currency)}</b></>
                                  )}
                              </div>
                              <span className="rg-go">{past ? 'View results' : t.registrationClosed ? 'View tournament' : 'Register'} <ArrowRight size={15} /></span>
                          </div>
                      </div>
                  );
                  if (waiting || !listLoaded) return <div className="rg-grid"><div className="rg-empty">Loading tournaments…</div></div>;
                  return (
                      <>
                          <div className="rg-grid">
                              {openEvents.length === 0 && (
                                  <div className="rg-empty">
                                      <Trophy size={26} />
                                      <span>{visible.length === 0 ? 'No tournaments match your search.' : 'No open registrations right now. Check back soon.'}</span>
                                  </div>
                              )}
                              {openEvents.map((t, i) => card(t, i, false))}
                          </div>
                          {pastEvents.length > 0 && (
                              <>
                                  <h2 className="rg-subhead">Past tournaments</h2>
                                  <div className="rg-grid">{pastEvents.map((t, i) => card(t, i, true))}</div>
                              </>
                          )}
                      </>
                  );
              })()}
          </div>
        </div>
      )
  }

  if (submitted) {
    return (
      <div className={`rg ${isRankd(selectedTournament) ? 'rg--rankd' : ''}`}>
        <div className="rg-page">
          <div className="rg-done">
              <div className="rg-done__icon"><CheckCircle size={36} /></div>
              <h2>You're in the queue!</h2>
              <p>
                  {formData.teamName ? <>Team <b>{formData.teamName}</b></> : 'Your registration'} has been sent to the organiser of <b>{selectedTournament.name}</b> for approval. You'll hear back once it's confirmed.
              </p>
              <button
                  type="button"
                  onClick={() => { setSubmitted(false); setFormData({ teamName: '', p1Name: '', p1Phone: '', p1Email: '', p1Photo: '', p1Cnic: '', p1Country: '', p2Name: '', p2Phone: '', p2Email: '', p2Photo: '', p2Cnic: '', p2Country: '' }); goToList(); }}
                  className="rg-btn rg-btn--primary"
              >
                  Browse more tournaments <ArrowRight size={16} />
              </button>
          </div>
        </div>
      </div>
    )
  }

  const sponsors = selectedTournament?.sponsors || [];
  const platinumSponsors = sponsors.filter(s => typeof s !== 'string' && s.tier === SponsorTier.PLATINUM);
  const goldSponsors = sponsors.filter(s => typeof s !== 'string' && s.tier === SponsorTier.GOLD);
  const silverSponsors = sponsors.filter(s => typeof s !== 'string' && s.tier === SponsorTier.SILVER);
  const legacySponsors = sponsors.filter(s => typeof s === 'string' || !s.tier);

  // Handle Legacy Sponsors vs New Sponsors
  const titleSponsor = selectedTournament.sponsors?.find((s: any) => typeof s !== 'string' && s.tier === SponsorTier.TITLE);

  const currentCategory = selectedTournament.categories?.find(c => c.id === selectedCategoryId);
  const isAmericanoMode = selectedTournament?.format === 'AMERICANO' ||
                         selectedTournament?.format === 'MEXICANO' ||
                         currentCategory?.format === 'AMERICANO' ||
                         currentCategory?.format === 'MEXICANO';

  const displayBanner = currentCategory?.bannerUrl || selectedTournament.bannerUrl;
  const displayFee = currentCategory?.entryFee ?? selectedTournament.entryFee;
  const isTeamAmericanoMode = isTeamAmericanoFormat(getActiveFormat(selectedTournament, selectedCategoryId));
  const displayPrize = currentCategory?.prizeMoney ?? selectedTournament.prizeMoney;
  const displayVenue = (currentCategory as any)?.venue || selectedTournament.venue;

  const currentAcceptedCount = (selectedTournament.teams || []).filter(t => t.status === 'ACCEPTED' && (!currentCategory || t.categoryId === currentCategory.id)).length;
  const currentMaxTeams = currentCategory ? currentCategory.maxTeams : selectedTournament.maxTeams;
  const isCurrentlyFull = currentMaxTeams ? currentAcceptedCount >= currentMaxTeams : false;
  const cur = selectedTournament.currency || 'PKR';

  const hero = (banner?: string, chip?: string) => (
      <section className="rg-hero">
          {isRankd(selectedTournament) ? <RankdArt className="rg-hero__img" /> : banner && <img className="rg-hero__img" src={banner} alt="" />}
          {titleSponsor && <img className="rg-hero__sponsor" src={titleSponsor.logo} alt="Title sponsor" />}
          <div className="rg-hero__inner">
              <div className="rg-hero__tags">
                  {selectedTournament.registrationClosed ? <span className="rg-pill rg-pill--muted">Registration closed</span> : <span className="rg-pill rg-pill--hot">Registration open</span>}
                  <span className="rg-pill">{selectedTournament.sport || 'Padel'}</span>
                  {chip && <span className="rg-pill">{chip}</span>}
              </div>
              <h1 className="rg-hero__title">{isRankd(selectedTournament) ? <RankdLogo className="rankd-logo" /> : selectedTournament.name}</h1>
              <div className="rg-hero__sub">
                  <span><MapPin size={15} /> {displayVenue || 'Venue TBD'}{selectedTournament.city ? ` · ${selectedTournament.city}` : ''}</span>
                  {dateRange(selectedTournament) && <span><Calendar size={15} /> {dateRange(selectedTournament)}</span>}
                  {selectedTournament.organizer && <span><Users size={15} /> By {selectedTournament.organizer}</span>}
              </div>
          </div>
      </section>
  );

  // Switched off by the organiser in admin: no form, on any link.
  if (selectedTournament.registrationClosed) {
      return (
        <div className={`rg ${isRankd(selectedTournament) ? 'rg--rankd' : ''}`}>
          <div className="rg-page rg-page--narrow">
              <button type="button" onClick={goToList} className="rg-back">
                  <ArrowLeft size={15} /> All tournaments
              </button>
              {hero(selectedTournament.bannerUrl)}
              <div className="rg-done" style={{ marginTop: 24 }}>
                  <h2>Registrations are closed</h2>
                  <p>Entries for <b>{selectedTournament.name}</b> have closed. You can still follow the matches, standings and live scores.</p>
                  <a className="rg-btn rg-btn--primary" href={`#tournament/${selectedTournament.slug || selectedTournament.id}`}>View tournament <ArrowRight size={16} /></a>
              </div>
          </div>
        </div>
      );
  }

  if (selectedTournament.isMultiCategory && !selectedCategoryId) {
      return (
        <div className={`rg ${isRankd(selectedTournament) ? 'rg--rankd' : ''}`}>
          <div className="rg-page rg-page--narrow">
              <button type="button" onClick={goToList} className="rg-back">
                  <ArrowLeft size={15} /> All tournaments
              </button>

              {hero(selectedTournament.bannerUrl)}

              <div className="rg-head" style={{ margin: '30px 0 16px' }}>
                  <span className="rg-eyebrow"><span className="rg-dot" /> Step 1 of 2</span>
                  <h2 className="rg-title" style={{ fontSize: 'clamp(26px, 3.6vw, 38px)' }}>Choose your <span>category.</span></h2>
              </div>

              <div className="rg-cats">
                  {selectedTournament.categories?.map((cat, i) => {
                      const acceptedCount = (selectedTournament.teams || []).filter(t => t.categoryId === cat.id && t.status === 'ACCEPTED').length;
                      const isFull = cat.maxTeams ? acceptedCount >= cat.maxTeams : false;
                      return (
                      <button
                        type="button"
                        key={cat.id}
                        disabled={isFull}
                        onClick={() => !isFull && setSelectedCategoryId(cat.id)}
                        className={`rg-cat ${isFull ? 'is-full' : ''}`}
                        style={{ animationDelay: `${Math.min(i, 8) * 70}ms` }}
                      >
                          <div className="rg-cat__media">{cat.bannerUrl && <img src={cat.bannerUrl} alt="" loading="lazy" />}</div>
                          <div className="rg-cat__body">
                              <div>
                                  <div className="rg-hero__tags" style={{ marginBottom: 8 }}>
                                      {cat.skillLevel && <span className="rg-pill rg-pill--muted">{cat.skillLevel}</span>}
                                      {isFull && <span className="rg-pill rg-pill--hot">Full</span>}
                                  </div>
                                  <div className="rg-cat__name">{cat.name}</div>
                              </div>
                              <div className="rg-cat__row">
                                  <div className="rg-fee"><small>Entry fee</small><b>{money(cat.entryFee, cur)}</b></div>
                                  {cat.maxTeams ? (
                                      <div className="rg-cat__spots">
                                          {acceptedCount} / {cat.maxTeams} teams
                                          <div className="rg-bar"><i style={{ width: `${Math.min(100, (acceptedCount / cat.maxTeams) * 100)}%` }} /></div>
                                      </div>
                                  ) : null}
                                  <span className="rg-go">{isFull ? 'Sold out' : <>Register <ArrowRight size={15} /></>}</span>
                              </div>
                          </div>
                      </button>
                      );
                  })}
              </div>
          </div>
        </div>
      )
  }

  const spotsLeft = currentMaxTeams ? Math.max(0, currentMaxTeams - currentAcceptedCount) : null;
  const p1Editable = !currentPlayer || isRegisteringForSomeoneElse;
  let step = 0;
  const nextStep = () => String(++step).padStart(2, '0');

  return (
    <div className={`rg ${isRankd(selectedTournament) ? 'rg--rankd' : ''}`}>
    <div className="rg-page rg-page--narrow">
      <button type="button" onClick={() => {
          if (selectedTournament.isMultiCategory) setSelectedCategoryId(null);
          else goToList();
      }} className="rg-back">
          <ArrowLeft size={15} /> {selectedTournament.isMultiCategory ? 'Back to categories' : 'All tournaments'}
      </button>

      {hero(displayBanner, currentCategory?.name)}

      <div className="rg-stats">
          <div className="rg-stat rg-stat--fee">
              <small><Ticket size={12} /> Entry</small>
              <b>{money(displayFee, cur)}</b>
              <em>{isTeamAmericanoMode ? (Number(displayFee) > 0 ? `per team · ${money(Math.round(Number(displayFee) / 2), cur)} each` : 'per team') : isAmericanoMode ? 'per player' : 'per team'}</em>
          </div>
          {!!displayPrize && (
              <div className="rg-stat rg-stat--prize">
                  <small><Trophy size={12} /> Prize pool</small>
                  <b>{money(displayPrize, cur)}</b>
              </div>
          )}
          <div className="rg-stat">
              <small><Swords size={12} /> Format</small>
              <b style={{ fontSize: 16 }}>{formatLabel(currentCategory?.format || selectedTournament.format)}</b>
          </div>
          {spotsLeft !== null ? (
              <div className="rg-stat">
                  <small><Users size={12} /> Spots left</small>
                  <b>{spotsLeft} <span style={{ color: 'var(--rg-muted)', fontSize: 13, fontWeight: 700 }}>of {currentMaxTeams}</span></b>
                  <div className="rg-bar"><i style={{ width: `${Math.min(100, (currentAcceptedCount / (currentMaxTeams || 1)) * 100)}%` }} /></div>
              </div>
          ) : selectedTournament.registrationDeadline ? (
              <div className="rg-stat">
                  <small><Clock size={12} /> Register by</small>
                  <b style={{ fontSize: 16 }}>{fmtDate(selectedTournament.registrationDeadline)}</b>
              </div>
          ) : null}
      </div>

      <form onSubmit={handleSubmit} className="rg-form">

        {/* Squad Selection (If logged in and has squads) */}
        {currentPlayer && squads.length > 0 && (
            <section className="rg-section">
                <div className="rg-section__head">
                    <div className="rg-section__title">
                        <h3>Fast registration</h3>
                        <p>Pick a saved squad to fill in your partner.</p>
                    </div>
                    {selectedSquadId && (
                        <button type="button" onClick={handleClearSquad} className="rg-btn rg-btn--ghost" style={{ minHeight: 34, fontSize: 12 }}>
                            Clear
                        </button>
                    )}
                </div>
                <div className="rg-squads">
                    {squads.map(squad => (
                        <button
                            type="button"
                            key={squad.id}
                            onClick={() => handleSelectSquad(squad)}
                            className={`rg-squad ${selectedSquadId === squad.id ? 'is-on' : ''}`}
                        >
                            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                                <div className="flex -space-x-3">
                                    <Avatar fallback={currentPlayer.name} src={currentPlayer.photoUrl} size="sm" className="border-2 border-[#071550] relative z-10" />
                                    <Avatar fallback={squad.partner.name} src={squad.partner.photoUrl} size="sm" className="border-2 border-[#071550]" />
                                </div>
                                <b style={{ fontSize: 14, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{squad.name}</b>
                            </div>
                            <span className="rg-hint">with {squad.partner.name}</span>
                        </button>
                    ))}
                    <button type="button" onClick={handleClearSquad} className={`rg-squad rg-squad--new ${!selectedSquadId ? 'is-on' : ''}`}>
                        <Plus size={18} /> New one-time team
                    </button>
                </div>
            </section>
        )}

        {/* Team Info */}
        {!isAmericanoMode && (
            <section className="rg-section">
              <div className="rg-section__head">
                  <span className="rg-step">{nextStep()}</span>
                  <div className="rg-section__title">
                      <h3>Your team</h3>
                      <p>{isTeamAmericanoMode ? 'Optional: leave blank to use both players\u2019 names.' : 'This is how you\u2019ll appear on brackets and the broadcast.'}</p>
                  </div>
              </div>
              <div className="rg-field">
                <label htmlFor="rg-team">Team name {!isTeamAmericanoMode && <b>*</b>}</label>
                <input
                  id="rg-team"
                  required={!isTeamAmericanoMode}
                  value={formData.teamName}
                  onChange={e => setFormData({...formData, teamName: e.target.value})}
                  disabled={!!selectedSquadId}
                  placeholder={isTeamAmericanoMode ? "Leave blank to use both players' names" : "e.g. The Match Up Pros"}
                />
                {isTeamAmericanoMode && (
                    <p className="rg-hint">Team Americano: you and your partner play every round together against a different team each time.</p>
                )}
              </div>
            </section>
        )}

        <div className={`rg-players ${isAmericanoMode ? 'is-solo' : ''}`}>
            {/* Player 1 */}
            <section className="rg-section">
                <div className="rg-section__head">
                    <span className="rg-step">{nextStep()}</span>
                    <div className="rg-section__title">
                        <h3>{isAmericanoMode ? 'Player' : 'Player 1'}</h3>
                        <p>{currentPlayer && !isRegisteringForSomeoneElse ? 'Filled in from your profile.' : 'Captain and main contact.'}</p>
                    </div>
                    {currentPlayer && !isRegisteringForSomeoneElse && <span className="rg-tag">You</span>}
                    <div
                        onClick={() => p1Editable && p1FileInputRef.current?.click()}
                        className={`rg-photo ${p1Editable ? 'is-editable' : ''}`}
                        title={p1Editable ? 'Add a photo' : undefined}
                    >
                        <span>{formData.p1Photo ? <img src={formData.p1Photo} alt="Player 1" /> : <Camera size={17} />}</span>
                        {p1Editable && (
                            <input type="file" ref={p1FileInputRef} onChange={(e) => handleImageChange(e, 'p1')} className="hidden" accept="image/*" />
                        )}
                    </div>
                </div>
                {currentPlayer && (
                    <label className="rg-check">
                        <input
                            type="checkbox"
                            checked={isRegisteringForSomeoneElse}
                            onChange={(e) => setIsRegisteringForSomeoneElse(e.target.checked)}
                        />
                        I'm registering for someone else
                    </label>
                )}
                <div className={`rg-fields ${p1Editable ? '' : 'is-locked'}`}>
                    <Input required label="Full name" value={formData.p1Name} onChange={(v: string) => p1Editable && setFormData({...formData, p1Name: v})} icon={<User size={16}/>} />
                    <Input required label="Phone" value={formData.p1Phone} onChange={(v: string) => p1Editable && setFormData({...formData, p1Phone: v})} icon={<Phone size={16}/>} type="tel" placeholder="+92 3XX XXXXXXX" />
                    <Input required label="Email" value={formData.p1Email} onChange={(v: string) => p1Editable && setFormData({...formData, p1Email: v})} icon={<Mail size={16}/>} type="email" />
                    <Input label="CNIC (optional)" value={formData.p1Cnic} onChange={(v: string) => p1Editable && setFormData({...formData, p1Cnic: v})} icon={<IdCard size={16}/>} placeholder="XXXXX-XXXXXXX-X" />
                </div>
                {selectedTournament.showNationFlags && (
                    <div style={{ marginTop: 14 }}>
                        <CountrySelect required label="Country" value={formData.p1Country} onChange={(code) => setFormData(prev => ({ ...prev, p1Country: code }))} />
                    </div>
                )}
            </section>

            {/* Player 2 */}
            {!isAmericanoMode && (
                <section className={`rg-section ${selectedSquadId ? 'is-linked' : ''}`}>
                    <div className="rg-section__head">
                        <span className="rg-step">{nextStep()}</span>
                        <div className="rg-section__title">
                            <h3>Player 2</h3>
                            <p>{selectedSquadId ? 'Your saved squad partner.' : 'Your partner\u2019s details.'}</p>
                        </div>
                        {selectedSquadId && <span className="rg-tag">Squad</span>}
                        <div
                            onClick={() => !selectedSquadId && p2FileInputRef.current?.click()}
                            className={`rg-photo ${!selectedSquadId ? 'is-editable' : ''}`}
                            title={!selectedSquadId ? 'Add a photo' : undefined}
                        >
                            <span>{formData.p2Photo ? <img src={formData.p2Photo} alt="Player 2" /> : <Camera size={17} />}</span>
                            {!selectedSquadId && (
                                <input type="file" ref={p2FileInputRef} onChange={(e) => handleImageChange(e, 'p2')} className="hidden" accept="image/*" />
                            )}
                        </div>
                    </div>
                    <div className={`rg-fields ${selectedSquadId ? 'is-locked' : ''}`}>
                        <Input required label="Full name" value={formData.p2Name} onChange={(v: string) => !selectedSquadId && setFormData({...formData, p2Name: v})} icon={<User size={16}/>} />
                        <Input required label="Phone" value={formData.p2Phone} onChange={(v: string) => !selectedSquadId && setFormData({...formData, p2Phone: v})} icon={<Phone size={16}/>} type="tel" placeholder="+92 3XX XXXXXXX" />
                        <Input required label="Email" value={formData.p2Email} onChange={(v: string) => !selectedSquadId && setFormData({...formData, p2Email: v})} icon={<Mail size={16}/>} type="email" />
                        <Input label="CNIC (optional)" value={formData.p2Cnic} onChange={(v: string) => !selectedSquadId && setFormData({...formData, p2Cnic: v})} icon={<IdCard size={16}/>} placeholder="XXXXX-XXXXXXX-X" />
                    </div>
                    {selectedTournament.showNationFlags && (
                        <div style={{ marginTop: 14 }}>
                            <CountrySelect required label="Country" value={formData.p2Country} onChange={(code) => setFormData(prev => ({ ...prev, p2Country: code }))} />
                        </div>
                    )}
                </section>
            )}
        </div>

        {isCurrentlyFull && (
            <div className="rg-alert">
                <AlertCircle size={18} /> Teams full. Registration is closed for this {currentCategory ? 'category' : 'tournament'}.
            </div>
        )}

        <div className="rg-submit">
            <button type="submit" disabled={loading || isCurrentlyFull} className="rg-btn rg-btn--primary rg-btn--block">
              {loading ? 'Submitting…' : isCurrentlyFull ? 'Sold out' : <>Submit registration <ArrowRight size={18} /></>}
            </button>
            {!isCurrentlyFull && <p>Entry {money(displayFee, cur)} · the organiser confirms your spot after review.</p>}
        </div>

        {/* Sponsor Footer Grid */}
        {(platinumSponsors.length > 0 || goldSponsors.length > 0 || silverSponsors.length > 0 || legacySponsors.length > 0) && (
            <div className="rg-partners">
                <h4>Our partners</h4>
                {platinumSponsors.length > 0 && (
                    <div className="rg-partners__row">
                        {platinumSponsors.map((s: any, i: number) => <img key={i} src={s.logo} alt="" style={{ height: 76 }} />)}
                    </div>
                )}
                {goldSponsors.length > 0 && (
                    <div className="rg-partners__row">
                        {goldSponsors.map((s: any, i: number) => <img key={i} src={s.logo} alt="" style={{ height: 60 }} />)}
                    </div>
                )}
                {(silverSponsors.length > 0 || legacySponsors.length > 0) && (
                    <div className="rg-partners__row">
                        {silverSponsors.map((s: any, i: number) => <img key={i} src={s.logo} alt="" style={{ height: 46 }} />)}
                        {legacySponsors.map((s: any, i: number) => <img key={`l-${i}`} src={typeof s === 'string' ? s : s.logo} alt="" style={{ height: 46 }} />)}
                    </div>
                )}
            </div>
        )}
      </form>
    </div>
    </div>
  );
};

// Text input with a leading icon, in the registration style.
const Input = ({ label, value, onChange, icon, type = "text", required = false, placeholder }: any) => (
  <div className="rg-field">
    <label>{label} {required && <b>*</b>}</label>
    <div className="rg-input">
      <input
        required={required}
        type={type}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {icon}
    </div>
  </div>
);
