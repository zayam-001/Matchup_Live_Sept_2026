// #admin: venue accounts (role "venue", made in the control panel) get the venue portal; everyone
// else gets the organiser portal as before.
import React, { Suspense, lazy, useEffect, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { auth, db } from '../services/storage';
import { BootSplash } from '../components/BootSplash';

const VenuePortal = lazy(() => import('./VenuePortal'));

export const AdminGate: React.FC<{ organiser: React.ReactNode; onLogout: () => void }> = ({ organiser, onLogout }) => {
    const [role, setRole] = useState<string | null | undefined>(undefined);
    useEffect(() => {
        if (!auth) { setRole(null); return; }
        return onAuthStateChanged(auth, async u => {
            if (!u) { setRole(null); return; }
            try { setRole(((await getDoc(doc(db, 'adminUsers', u.uid))).data()?.role as string) || null); }
            catch { setRole(null); }
        });
    }, []);
    if (role === undefined) return <BootSplash />;
    if (role === 'venue') return <Suspense fallback={<BootSplash />}><VenuePortal onLogout={onLogout} /></Suspense>;
    return <>{organiser}</>;
};

export default AdminGate;
