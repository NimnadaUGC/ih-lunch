import { useEffect, useState, useCallback } from 'react';
import { auth, db } from './firebase';
import { doc, getDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';

const OWNER_EMAIL = ((import.meta.env.VITE_OWNER_EMAIL as string | undefined) || 'nimnada@ideahub.lk').toLowerCase();

function normalizeRole(value: unknown): 'user' | 'manager' | 'admin' {
  if (value === 'admin') return 'admin';
  if (value === 'manager') return 'manager';
  return 'user';
}

export function useAuthRole(user: User | null) {
  const [role, setRole] = useState<'user'|'manager'|'admin'|null>(null);
  const [claimsLoading, setClaimsLoading] = useState(false);
  const [docRole, setDocRole] = useState<'user'|'manager'|'admin'|null>(null);

  const loadRole = useCallback(async (forceRefresh = false) => {
    if (!user) { setRole(null); return; }
    setClaimsLoading(true);
    try {
      const tokenResult = await user.getIdTokenResult(forceRefresh);
      const r = (tokenResult.claims as any).role as string | undefined;
      const claimsRole = normalizeRole(r);
      // Merge with docRole (doc can override to manager/admin if claims missing)
      const finalRole = (docRole === 'admin' || claimsRole === 'admin') ? 'admin'
        : (docRole === 'manager' || claimsRole === 'manager') ? 'manager'
        : 'user';
      setRole(finalRole);
    } finally { setClaimsLoading(false); }
  }, [user, docRole]);

  useEffect(() => { loadRole(false); }, [loadRole]);

  // One-time doc role lookup (no realtime listener) to avoid noisy permission-denied logs.
  useEffect(() => {
    (async () => {
      if (!user) { setDocRole(null); setRole(null); return; }
      const email = user.email?.toLowerCase?.() || '';
      const isAllowed = email.endsWith('@ideahub.lk') || email === OWNER_EMAIL;
      if (!isAllowed) { setDocRole(null); setRole(null); return; }
      try {
        const ref = doc(db, 'users', user.uid);
        const snap = await getDoc(ref);
        const docRoleRaw = snap.exists() ? (snap.data() as any).role : null;
        setDocRole(docRoleRaw ? normalizeRole(docRoleRaw) : null);
      } catch (err:any) {
        // Swallow permission errors; claims will drive the role.
        if (err?.code !== 'permission-denied') {
          console.warn('User role doc fetch failed', err);
        }
        setDocRole(null);
      }
    })();
  }, [user?.uid, user?.email]);

  return { role, claimsLoading, refreshRole: () => loadRole(true) };
}