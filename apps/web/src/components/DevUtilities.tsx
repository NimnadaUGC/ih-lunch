import React, { useEffect, useState } from 'react';
import { db, auth } from '../lib/firebase';
import { doc, setDoc, collection, addDoc, getDoc, getDocs, query, where, deleteDoc } from 'firebase/firestore';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';

// Visible only if user has @ideahub.lk and appId placeholder warning still or no data.
export const DevUtilities: React.FC<{ show:boolean }> = ({ show }) => {
  const [msg,setMsg] = useState<string>('');
  const [claimsRole,setClaimsRole] = useState<string|undefined>();
  const [docRole,setDocRole] = useState<string|undefined>();
  if (!show) return null;
  const uid = auth.currentUser?.uid;
  // Use same canonical date used elsewhere (Asia/Colombo local) so queries line up
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });

  useEffect(() => {
    const load = async () => {
      if (!auth.currentUser) { setClaimsRole(undefined); setDocRole(undefined); return; }
      try {
        const token = await auth.currentUser.getIdTokenResult();
        setClaimsRole((token.claims as any).role as string|undefined);
      } catch {/* ignore */}
      try {
        const snap = await getDoc(doc(db,'users', auth.currentUser.uid));
        if (snap.exists()) setDocRole((snap.data() as any).role);
      } catch {/* ignore */}
    };
    load();
  }, [uid]);
  const seedSettings = async () => {
    const ownerEmail = (import.meta.env.VITE_OWNER_EMAIL as string | undefined) || (auth.currentUser?.email || '');
    await setDoc(doc(db,'settings','global'), {
      ownerEmail,
      pollOpenTime: '08:30',
      pollCloseTime: '11:30',
      pollDaysOfWeek: ['1','2','3','4','5'],
      adequacyPeoplePerPacket: 1.45,
      defaultShopId: 'mainShop'
    }, { merge: true });
    setMsg('Seeded settings/global');
    refreshRoles();
  };
  const seedShop = async () => {
    await setDoc(doc(db,'shops','mainShop'), {
      name: 'Sample Caterer', isActive: true,
      menu: { chicken:{ price:500, enabled:true }},
      sharedDiscountPerPerson: { chicken:50 }
    }, { merge: true });
    setMsg('Seeded shops/mainShop');
  };
  const createPoll = async () => {
    const ref = await addDoc(collection(db,'polls'), {
  date: today, state:'open', openAt: Date.now(), closeAt: Date.now()+3600000,
      shopId:'mainShop', adequacyPeoplePerPacket:1.45,
      counts:{ brought:0, shared:0, single:0 }, calc:{}
    });
    setMsg('Created poll '+ref.id);
  };
  const seedUserDoc = async () => {
    if (!auth.currentUser) { setMsg('Login first'); return; }
  const token = await auth.currentUser.getIdTokenResult();
  const claimsRole = (token.claims as any).role || 'user';
  const ownerEmail = (import.meta.env.VITE_OWNER_EMAIL as string | undefined)?.toLowerCase() || 'nimnada@ideahub.lk';
  const email = (auth.currentUser.email || '').toLowerCase();
  // For seeding purposes, write admin into user doc if this is the designated owner.
  // Note: This does NOT grant permissions (claims control access). It's UI mirror only.
  const role = email === ownerEmail ? 'admin' : claimsRole;
    await setDoc(doc(db,'users', auth.currentUser.uid), {
      email: auth.currentUser.email,
      displayName: auth.currentUser.displayName,
      photoURL: auth.currentUser.photoURL,
      role
    }, { merge: true });
  setMsg('Seeded/updated user doc with role='+role+' (claims='+claimsRole+')');
    refreshRoles();
  };
  const seedAll = async () => {
    // Seed only if missing; otherwise quick status message.
    let created: string[] = [];
    // settings
    const settingsSnap = await getDoc(doc(db,'settings','global'));
    if (!settingsSnap.exists()) { await seedSettings(); created.push('settings'); }
    // shop
    const shopSnap = await getDoc(doc(db,'shops','mainShop'));
    if (!shopSnap.exists()) { await seedShop(); created.push('shop'); }
    // user doc always merge
    await seedUserDoc(); created.push('user');
    // poll for today
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
    const pollQ = query(collection(db,'polls'), where('date','==', today));
    const pollSnap = await getDocs(pollQ);
    if (pollSnap.empty) { await createPoll(); created.push('poll'); }
    // Seed a few ledger entries for visualization
    const ledgerSnap = await getDocs(collection(db,'fund_ledger'));
    if (ledgerSnap.empty) {
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  await addDoc(collection(db,'fund_ledger'), { date: todayStr, type:'collection', amount: 1500, note:'Employee collection (surplus)', createdAt: Date.now() });
  await addDoc(collection(db,'fund_ledger'), { date: todayStr, type:'withdrawal', amount: 800, note:'Shortage Cover', createdAt: Date.now() });
      created.push('ledger');
    }
    // Seed funds/day history if empty
    const fundsSnap = await getDocs(collection(db,'funds'));
    if (fundsSnap.empty) {
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
      await addDoc(collection(db,'funds'), { date: todayStr, shopId:'mainShop', poolDelta: 700, packets: 6, cost: 1200, collection: 1900 });
      created.push('funds');
    }
    setMsg(created.length? 'Seeded: '+created.join(', ') : 'Everything already present.');
  };
  const clearTodayPolls = async () => {
    const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
    const polls = await getDocs(query(collection(db,'polls'), where('date','==', today)));
    for (const d of polls.docs) {
      // delete votes subcollection first
      const votes = await getDocs(collection(db,'polls', d.id, 'votes'));
      for (const v of votes.docs) await deleteDoc(v.ref);
      await deleteDoc(d.ref);
    }
    setMsg('Cleared all polls for today');
  };
  const runSchedulerNow = async () => {
    try {
      const region = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
      const proj = import.meta.env.VITE_FIREBASE_PROJECT_ID;
      const useEmu = (import.meta.env.VITE_FIREBASE_EMULATORS === '1') || (typeof window !== 'undefined' && window.location.hostname === 'localhost');
      const host = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST || 'localhost';
      const port = Number(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT) || 5001;
      const base = useEmu ? `http://${host}:${port}/${proj}/${region}` : `https://${region}-${proj}.cloudfunctions.net`;
      const url = `${base}/nextActionsTickHttp`;
      const secret = import.meta.env.VITE_CRON_SECRET || 'dev-secret';
      const res = await fetch(url, { method:'POST', headers: { 'x-cron-secret': secret } });
      const data = await res.json().catch(()=>({}));
      setMsg(`NextActions tick: ${res.status} ${JSON.stringify(data)}`);
    } catch (e:any) {
      setMsg(`NextActions tick error: ${e?.message||e}`);
    }
  };
  const recomputeNextActions = async () => {
    try {
      const region = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
      const proj = import.meta.env.VITE_FIREBASE_PROJECT_ID;
      const useEmu = (import.meta.env.VITE_FIREBASE_EMULATORS === '1') || (typeof window !== 'undefined' && window.location.hostname === 'localhost');
      const host = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST || 'localhost';
      const port = Number(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT) || 5001;
      const base = useEmu ? `http://${host}:${port}/${proj}/${region}` : `https://${region}-${proj}.cloudfunctions.net`;
      const url = `${base}/recomputeNextActionsHttp`;
      const secret = import.meta.env.VITE_CRON_SECRET || 'dev-secret';
      const res = await fetch(url, { method:'POST', headers: { 'x-cron-secret': secret } });
      const data = await res.json().catch(()=>({}));
      setMsg(`Recomputed NextActions: ${res.status} ${JSON.stringify(data)}`);
    } catch (e:any) {
      setMsg(`Recompute error: ${e?.message||e}`);
    }
  };
  const forceOpenToday = async () => {
    try {
      const fn = httpsCallable(functionsClient, 'forceOpenTodayPoll');
      const res:any = await fn({});
      setMsg(`forceOpenTodayPoll: ${res.data?.status||'ok'}`);
    } catch (e:any) {
      setMsg(`forceOpenTodayPoll error: ${e?.message||e}`);
    }
  };
  const refreshRoles = async () => {
    if (!auth.currentUser) return;
    try {
      const token = await auth.currentUser.getIdTokenResult(true);
      setClaimsRole((token.claims as any).role as string|undefined);
    } catch {}
    try {
      const snap = await getDoc(doc(db,'users', auth.currentUser.uid));
      if (snap.exists()) setDocRole((snap.data() as any).role);
    } catch {}
  };
  const debugRole = async () => {
    if (!auth.currentUser) { setMsg('Login first'); return; }
    try {
  const fn = httpsCallable(functionsClient,'debugRole');
      const res:any = await fn({});
      setMsg('debugRole: '+ JSON.stringify(res.data));
    } catch (e:any) {
      setMsg('debugRole error: '+ (e.message||'unknown'));
    }
  };
  return (
    <div className="bg-amber-50 border border-amber-300 p-3 rounded text-[11px] space-y-2">
      <p className="font-semibold text-amber-800">Dev Utilities (local only)</p>
      <div className="flex flex-wrap gap-2">
        <button onClick={seedAll} className="px-3 py-1.5 bg-emerald-700 text-white rounded font-medium">Seed Missing Core Data</button>
        <button onClick={refreshRoles} className="px-3 py-1.5 bg-indigo-600 text-white rounded">Refresh Roles</button>
        <button onClick={debugRole} className="px-3 py-1.5 bg-slate-700 text-white rounded">Debug Role</button>
  <button onClick={forceOpenToday} className="px-3 py-1.5 bg-slate-900 text-white rounded">Force Open Today</button>
  <button onClick={clearTodayPolls} className="px-3 py-1.5 bg-rose-600 text-white rounded">Clear Today’s Polls</button>
      </div>
      {msg && <p className="text-amber-700">{msg}</p>}
      <div className="text-amber-700 space-y-1">
        <p>Claims role: {claimsRole || '(none)'}</p>
        <p>User doc role: {docRole || '(none)'}</p>
      </div>
      <p className="text-amber-700">Remove before production.</p>
    </div>
  );
};

export default DevUtilities;