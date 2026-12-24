import React, { useState } from 'react';
import { toast } from './Toast';

/** Admin on/off switch for a tournament's public registration. Saves as soon as it is flipped. */
export const RegistrationSwitch: React.FC<{ closed: boolean; onChange: (closed: boolean) => Promise<unknown> }> = ({ closed, onChange }) => {
    const [saving, setSaving] = useState(false);
    const flip = async () => {
        setSaving(true);
        try {
            await onChange(!closed);
            toast.success(closed ? 'Registrations are open' : 'Registrations are closed');
        } catch (e: any) {
            toast.error("Couldn't change registrations", e?.message || 'Please try again.');
        }
        setSaving(false);
    };
    return (
        <div className="flex items-center justify-between gap-4 bg-surface-ground border border-white/10 rounded-xl px-4 py-3">
            <div>
                <div className="text-white text-sm font-bold">Registrations {closed ? 'closed' : 'open'}</div>
                <div className="text-content-muted text-xs mt-0.5">
                    {closed ? 'Players see "Registrations closed". You can still add teams yourself.' : 'Players can sign up from the registration link.'}
                </div>
            </div>
            <button
                type="button"
                role="switch"
                aria-checked={!closed}
                aria-label="Registrations open"
                disabled={saving}
                onClick={flip}
                className={`relative w-12 h-7 rounded-full shrink-0 transition-colors disabled:opacity-50 ${closed ? 'bg-white/20' : 'bg-green-500'}`}
            >
                <span className={`absolute top-1 left-1 w-5 h-5 rounded-full bg-white transition-transform ${closed ? '' : 'translate-x-5'}`} />
            </button>
        </div>
    );
};
