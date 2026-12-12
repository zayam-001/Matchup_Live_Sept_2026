import React from 'react';
import { Calendar, ChevronLeft, ChevronRight, List } from 'lucide-react';
import { Logo } from './ui/Logo';

// ── Portal shell: collapsible sidebar + top bar (UI only) ────────────────────
export type ShellItem = { key: string; label: string; icon: React.ReactNode; active?: boolean; badge?: number; onClick: () => void; tone?: 'danger' };
export type ShellSection = { title?: string; items: ShellItem[] };

export const AdminShell: React.FC<{
    collapsed: boolean;
    onToggle: () => void;
    mobileOpen: boolean;
    setMobileOpen: (v: boolean) => void;
    sections: ShellSection[];
    footer: ShellItem[];
    crumbs: string[];
    topActions?: React.ReactNode;
    userEmail?: string;
    userName?: string;
    onProfile?: () => void;
    /** Small label under the brand: "Organizer" unless set (the venue portal says "Venue"). */
    roleLabel?: string;
    children: React.ReactNode;
}> = ({ collapsed, onToggle, mobileOpen, setMobileOpen, sections, footer, crumbs, topActions, userEmail, userName, onProfile, roleLabel = 'Organizer', children }) => {
    const nameParts = (userName?.trim() || (userEmail || 'A').split('@')[0]).split(/[\s._\-+0-9]+/).filter(Boolean);
    const initials = (nameParts.length > 1 ? nameParts[0][0] + nameParts[1][0] : (nameParts[0] || 'A').slice(0, 2)).toUpperCase();
    const today = new Date().toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
    const renderItem = (it: ShellItem) => (
        <button key={it.key} type="button" onClick={() => { it.onClick(); setMobileOpen(false); }} className={`admx-nav__item ${it.active ? 'is-on' : ''} ${it.tone === 'danger' ? 'is-danger' : ''}`} title={collapsed ? it.label : undefined} aria-current={it.active ? 'page' : undefined}>
            <span className="admx-nav__icon">{it.icon}</span>
            <span className="admx-nav__label">{it.label}</span>
            {!!it.badge && <span className="admx-nav__badge">{it.badge}</span>}
        </button>
    );
    return (
        <div className={`admx ${collapsed ? 'is-collapsed' : ''} ${mobileOpen ? 'is-mobile-open' : ''}`}>
            <div className="admx-scrim" onClick={() => setMobileOpen(false)} aria-hidden="true" />
            <aside className="admx-side" aria-label="Admin navigation">
                <div className="admx-brand">
                    <span className="admx-brand__logo"><Logo size={40} /></span>
                    <span className="admx-brand__name">Match Up<small>{roleLabel}</small></span>
                </div>
                <nav className="admx-nav">
                    {sections.map((sec, i) => (
                        <div key={i} className="admx-nav__section">
                            {sec.title && <span className="admx-nav__title">{sec.title}</span>}
                            {sec.items.map(renderItem)}
                        </div>
                    ))}
                </nav>
                <div className="admx-nav admx-nav--foot">
                    {footer.map(renderItem)}
                    <button type="button" className="admx-collapse" onClick={onToggle} title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}>
                        <ChevronLeft size={16} className="admx-collapse__icon" />
                        <span className="admx-nav__label">Collapse</span>
                    </button>
                </div>
            </aside>
            <div className="admx-main">
                <header className="admx-top">
                    <button type="button" className="admx-burger" onClick={() => setMobileOpen(true)} aria-label="Open navigation"><List size={18} /></button>
                    <div className="admx-crumbs">
                        {crumbs.map((c, i) => (
                            <React.Fragment key={i}>
                                {i > 0 && <ChevronRight size={13} />}
                                <span className={i === crumbs.length - 1 ? 'is-here' : ''}>{c}</span>
                            </React.Fragment>
                        ))}
                    </div>
                    <div className="admx-top__right">
                        <span className="admx-date"><Calendar size={14} /> {today}</span>
                        {topActions}
                        <button type="button" className="admx-avatar" title={`${userName || ''} ${userEmail ? `(${userEmail})` : ''} · Profile`.trim()} onClick={onProfile}>{initials}</button>
                    </div>
                </header>
                <div className="admx-content">{children}</div>
            </div>
        </div>
    );
};

