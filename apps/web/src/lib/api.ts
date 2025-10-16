import { collection, doc, onSnapshot, query, setDoc, updateDoc, where, getDocs, getDoc, addDoc, deleteDoc } from 'firebase/firestore';
import { db, auth, functionsClient } from './firebase';
import { httpsCallable } from 'firebase/functions';
import { computeCalc } from './calc';

export interface PollDoc { id: string; date: string; state: string; counts?: any; adequacyPeoplePerPacket?: number; }

export function listenTodayPoll(callback: (poll: any | null) => void) {
  // Use same date canonicalization as functions: local day for Asia/Colombo
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' }); // YYYY-MM-DD
  const q = query(collection(db, 'polls'), where('date','==', today));
  return onSnapshot(
    q,
    snap => {
      if (snap.empty) { callback(null); return; }
      // Skip any polls that were terminated (manager mistaken open) – treat as non-existent
      const activePolls = snap.docs.filter(d => (d.get('state') !== 'terminated'));
      if (activePolls.length === 0) { callback(null); return; }
      
      // Priority: 1) Currently open/closing_soon polls, 2) Most recent by openAt
      // This ensures we show the active poll (regular or quick) that users should interact with
      const openOrClosingSoon = activePolls.find(d => {
        const state = d.get('state');
        return state === 'open' || state === 'closing_soon';
      });
      
      if (openOrClosingSoon) {
        callback({ id: openOrClosingSoon.id, ...openOrClosingSoon.data() });
        return;
      }
      
      // If no open polls, return the most recent one (by openAt timestamp)
      const sorted = activePolls.sort((a, b) => {
        const aOpen = a.get('openAt') || 0;
        const bOpen = b.get('openAt') || 0;
        return bOpen - aOpen; // Descending (most recent first)
      });
      callback({ id: sorted[0].id, ...sorted[0].data() });
    },
    err => {
      console.error('listenTodayPoll Firestore error', err.code, err.message);
      callback(null);
    }
  );
}

export async function castVote(pollId: string, choice: 'brought'|'shared'|'single', category?: string, quantity?: number) {
  if (!auth.currentUser) throw new Error('not authed');
  const ref = doc(db, 'polls', pollId, 'votes', auth.currentUser.uid);
  await setDoc(ref, {
    choice,
    category: category || null,
    quantity: choice==='single' ? Math.max(1, Number(quantity)||1) : null,
    email: auth.currentUser.email || null,
    displayName: auth.currentUser.displayName || null,
    photoURL: (auth.currentUser as any).photoURL || null,
    updatedAt: Date.now(),
    createdAt: Date.now()
  }, { merge: true });
}

export async function clearVote(pollId: string) {
  if (!auth.currentUser) throw new Error('not authed');
  const ref = doc(db, 'polls', pollId, 'votes', auth.currentUser.uid);
  await deleteDoc(ref);
}

export async function recomputeAndStore(poll: any) {
  const counts = poll.counts || { brought:0, shared:0, single:0 };
  const calc = computeCalc(counts.brought, counts.shared, counts.single, poll.adequacyPeoplePerPacket || 1.45);
  const ref = doc(db, 'polls', poll.id);
  await updateDoc(ref, { calc });
}

export function listenShop(shopId: string, callback: (shop: any | null) => void) {
  const ref = doc(db, 'shops', shopId);
  return onSnapshot(ref, snap => {
    if (!snap.exists()) { callback(null); return; }
    callback({ id: snap.id, ...snap.data() });
  });
}

// Create today's poll using values from settings/global if one doesn't exist yet
export async function openTodayPollFromSettings() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  // Check existing polls for today
  const existing = await getDocs(query(collection(db,'polls'), where('date','==', today)));
  
  // Check if an ACTIVE poll already exists
  const activeExists = existing.docs.find(d => {
    const state = d.get('state');
    return state === 'open' || state === 'closing_soon';
  });
  if (activeExists) return { id: activeExists.id, status: 'exists' } as const;
  
  // Check if today already has a FINALIZED poll - prevent creating another one
  const finalizedExists = existing.docs.find(d => {
    const state = d.get('state');
    const finalizedAt = d.get('finalizedAt');
    return state === 'delivered' && finalizedAt;
  });
  if (finalizedExists) {
    // Calculate next poll date (tomorrow)
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextPollDate = tomorrow.toLocaleDateString('en-US', { 
      weekday: 'short', 
      day: 'numeric', 
      month: 'short' 
    });
    throw new Error(`Today's poll is already finalized.\n\nPlease open a poll on ${nextPollDate} instead.`);
  }

  // Load settings
  const settingsSnap = await getDoc(doc(db,'settings','global'));
  if (!settingsSnap.exists()) throw new Error('Missing settings/global');
  const s:any = settingsSnap.data();
  const openTime: string = s.pollOpenTime || '08:30';
  const closeTime: string = s.pollCloseTime || '11:30';
  // Compute timestamps for today using Asia/Colombo timezone like the backend
  const tz = 'Asia/Colombo';
  const baseStr = new Date().toLocaleDateString('en-US', { timeZone: tz }); // MM/DD/YYYY
  const openAt = new Date(baseStr + ' ' + openTime + ':00 GMT+0530').getTime();
  const closeAt = new Date(baseStr + ' ' + closeTime + ':00 GMT+0530').getTime();

  const ref = await addDoc(collection(db,'polls'), {
    date: today,
    state: 'open',
    openAt,
    closeAt,
    shopId: s.defaultShopId || null,
    adequacyPeoplePerPacket: s.adequacyPeoplePerPacket || 1.45,
    counts: { brought:0, shared:0, single:0 },
    calc: {}
  });
  return { id: ref.id, status: 'created' } as const;
}

// Local quick poll creator (client-side) for resilience in dev/emulator
export async function startQuickPollLocal(minutes: number = 30) {
  const now = Date.now();
  const settingsSnap = await getDoc(doc(db,'settings','global'));
  if (!settingsSnap.exists()) throw new Error('Missing settings/global');
  const s:any = settingsSnap.data();
  const tz = 'Asia/Colombo';
  const baseStr = new Date().toLocaleDateString('en-US', { timeZone: tz });
  const openAt = now;
  const closeAt = now + Math.max(5, Math.min(240, Number(minutes)||30)) * 60 * 1000;
  const ref = await addDoc(collection(db,'polls'), {
    date: new Date().toLocaleDateString('en-CA', { timeZone: tz }),
    state: 'open',
    openAt,
    closeAt,
    shopId: s.defaultShopId || null,
    adequacyPeoplePerPacket: s.adequacyPeoplePerPacket || 1.45,
    counts: { brought:0, shared:0, single:0 },
    calc: {},
    quick: true
  });
  return { id: ref.id, status: 'created' } as const;
}

// Helper: timeout wrapper
async function withTimeout<T>(p: Promise<T>, ms = 6000): Promise<T> {
  return await Promise.race([
    p,
    new Promise<T>((_, reject) => setTimeout(()=> reject(new Error('timeout')), ms))
  ]) as T;
}

// Fallback wrappers that try callable first, then local
export async function openTodayPollWithFallback() {
  // Try local first for best UX
  try {
    return await openTodayPollFromSettings();
  } catch (localErr: any) {
    // If local validation fails (e.g., finalized poll), propagate the error
    if (localErr?.message?.includes('finalized')) {
      throw localErr;
    }
  }
  try {
    const fn = httpsCallable(functionsClient, 'forceOpenTodayPoll');
    const res:any = await withTimeout(fn({}), 6000);
    return res?.data || { status:'ok' };
  } catch (callableErr: any) {
    // If backend validation fails, propagate the error message
    if (callableErr?.message) {
      throw new Error(callableErr.message);
    }
    // Last resort: try local again
    return await openTodayPollFromSettings();
  }
}

export async function startQuickPollWithFallback(minutes:number = 30) {
  try {
    const fn = httpsCallable(functionsClient, 'startQuickPoll');
    const res:any = await withTimeout(fn({ minutes }), 6000);
    return res?.data || { status:'ok' };
  } catch (callableErr: any) {
    // If backend validation fails, propagate the error message
    if (callableErr?.message) {
      throw new Error(callableErr.message);
    }
    return await startQuickPollLocal(minutes);
  }
}
