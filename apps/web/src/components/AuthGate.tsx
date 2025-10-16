import React, { useEffect, useRef, useState } from 'react';
import { initFirebase, auth, signInWithGoogle, signOutUser, db } from '../lib/firebase';
import { listenTodayPoll, openTodayPollWithFallback, startQuickPollWithFallback } from '../lib/api';
import { VoteForm } from './VoteForm';
import { PollCard } from './PollCard';
import { computeCalc } from '../lib/calc';
import { initMessaging } from '../lib/firebase';
import { Timeline } from './Timeline';
import { httpsCallable } from 'firebase/functions';
import { doc, getDoc, setDoc } from 'firebase/firestore';
import { functionsClient } from '../lib/firebase';
// (dev-only emulator login removed)
import { useAuthRole } from '../lib/auth';
import VotesStream from './VotesStream';
import LedgerSummary from './LedgerSummary';
import MyResponse from './MyResponse';
import { Segmented } from './ui/Segmented';
import { Card, CardHeader, CardFooter } from './ui/Card';
import { History as HistoryIcon, Wallet, Users, BarChart3, Settings2, Bell, LogOut, User, LogIn, UserPlus, ShieldCheck, Clock, Smartphone, Mail, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import AppIcon from './ui/AppIcon';
import Avatar from './ui/Avatar';

initFirebase();

export const AuthGate: React.FC = () => {
  const [user, setUser] = useState<import('firebase/auth').User | null>(null);
  const [loading, setLoading] = useState(true);
  const [poll, setPoll] = useState<any | null>(null);
  const { role, claimsLoading, refreshRole } = useAuthRole(user);
  const [fcmToken, setFcmToken] = useState<string| null>(null);
  const [msg, setMsg] = useState<any|null>(null);
  const [elevateStatus,setElevateStatus] = useState<string>('');
  const [showFullTimeline, setShowFullTimeline] = useState(false);
  const [tab, setTab] = useState<'poll'|'ledger'|'activity'|'timeline'|'profile'>('poll');
  const [nowTs, setNowTs] = useState(Date.now());
  const pressTimer = useRef<number | null>(null);
  const [nextStartAt, setNextStartAt] = useState<number | null>(null);
  const [todayOpenAt, setTodayOpenAt] = useState<number | null>(null);
  const [todayCloseAt, setTodayCloseAt] = useState<number | null>(null);
  const [calling, setCalling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const attemptedAutoOpenRef = useRef(false);
  const ownerEnsureAttemptRef = useRef(false);
  const isIdeahubUser = !!user?.email?.toLowerCase?.().endsWith('@ideahub.lk');

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(u => {
      if (u && !u.email?.endsWith('@ideahub.lk')) {
        // force sign out if wrong domain
        signOutUser();
        setUser(null);
      } else {
        setUser(u);
      }
      setLoading(false);
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user || !isIdeahubUser) { setPoll(null); return; }
    const unsub = listenTodayPoll(p => setPoll(p));
    return () => unsub();
  }, [user, isIdeahubUser]);

  // Load settings and compute next poll start (Asia/Colombo)
  useEffect(() => {
    if (!user || !isIdeahubUser) {
      setTodayOpenAt(null);
      setTodayCloseAt(null);
      setNextStartAt(null);
      return;
    }
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'global'));
        if (!snap.exists()) return;
        const s:any = snap.data();
        const tz = 'Asia/Colombo';
        const openTime: string = s.pollOpenTime || '08:30';
        const closeTime: string = s.pollCloseTime || '11:30';
        const days: string[] = s.pollDaysOfWeek || [];
        const now = new Date();
        for (let i=0;i<14;i++) {
          const day = new Date(now.getTime() + i*24*60*60*1000);
          const dStr = day.toLocaleDateString('en-US', { timeZone: tz });
          const midnight = new Date(dStr + ' 00:00:00 GMT+0530');
          const weekday = midnight.getDay().toString();
          if (days.length && !days.includes(weekday)) continue;
          const openDate = new Date(dStr + ' ' + openTime + ':00 GMT+0530');
          const closeDate = new Date(dStr + ' ' + closeTime + ':00 GMT+0530');
          if (i===0) {
            setTodayOpenAt(openDate.getTime());
            setTodayCloseAt(closeDate.getTime());
            if (now.getTime() < openDate.getTime()) { setNextStartAt(openDate.getTime()); break; }
          } else {
            setNextStartAt(openDate.getTime());
            break;
          }
        }
      } catch {/* ignore */}
    })();
  }, [user?.uid, isIdeahubUser]);

  // Ticker for countdown
  useEffect(() => {
    if (!poll) return;
    const id = setInterval(()=> setNowTs(Date.now()), 30000);
    return () => clearInterval(id);
  }, [poll?.id]);

  useEffect(() => {
    ownerEnsureAttemptRef.current = false;
  }, [user?.uid]);

  // Ensure the user's profile document exists for downstream role checks when the Cloud Function hasn't run yet (emulator/dev).
  useEffect(() => {
    if (!user || !isIdeahubUser) return;
    (async () => {
      try {
        await setDoc(doc(db, 'users', user.uid), {
          email: user.email || null,
          displayName: user.displayName || null,
          photoURL: user.photoURL || null,
          lastSeenAt: Date.now(),
        }, { merge: true });
      } catch (err) {
        console.warn('Failed to sync user profile', err);
      }
    })();
  }, [user?.uid, user?.email, user?.displayName, user?.photoURL, isIdeahubUser]);

  // Ensure owner admin claim if signed in as designated email
  useEffect(()=> {
    if (!user?.email) return;
    if (user.email.toLowerCase() !== 'nimnada@ideahub.lk') return;
    if (ownerEnsureAttemptRef.current) return;
    ownerEnsureAttemptRef.current = true;
    (async () => {
      try {
	const fn = httpsCallable(functionsClient, 'ensureOwnerAdmin');
        const res:any = await fn({});
        if (res?.data?.status === 'upgraded') {
          await user.getIdToken(true);
          refreshRole();
          setElevateStatus('Owner upgraded to admin');
          return;
        }
        if (res?.data?.status === 'already_admin') {
          setElevateStatus('Owner already admin');
          return;
        }
      } catch (err) {
        console.warn('ensureOwnerAdmin callable failed, attempting HTTP fallback', err);
        try {
          const token = await user.getIdToken();
          const region = import.meta.env.VITE_FIREBASE_FUNCTIONS_REGION || 'us-central1';
          const proj = import.meta.env.VITE_FIREBASE_PROJECT_ID;
          const isLocalhost = typeof window !== 'undefined' && window.location.hostname === 'localhost';
          const useEmu = (import.meta.env.VITE_USE_FUNCTIONS_EMULATOR ?? (isLocalhost ? '1' : '0')) === '1';
          const host = import.meta.env.VITE_FUNCTIONS_EMULATOR_HOST || 'localhost';
          const port = Number(import.meta.env.VITE_FUNCTIONS_EMULATOR_PORT) || 5001;
          const base = useEmu ? `http://${host}:${port}/${proj}/${region}` : `https://${region}-${proj}.cloudfunctions.net`;
          const res = await fetch(`${base}/ensureOwnerAdminHttp`, {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });
          if (!res.ok) throw new Error(`HTTP fallback failed: ${res.status}`);
          const data = await res.json().catch(() => ({}));
          if (data?.status === 'upgraded') {
            await user.getIdToken(true);
            refreshRole();
            setElevateStatus('Owner upgraded to admin');
          } else if (data?.status === 'already_admin') {
            setElevateStatus('Owner already admin');
          }
        } catch (fallbackErr) {
          console.warn('ensureOwnerAdmin fallback failed', fallbackErr);
          setElevateStatus('Owner admin upgrade failed (CORS). Start emulators or deploy updated ensureOwnerAdminHttp.');
        }
      }
    })();
  }, [user?.uid, refreshRole]);

  // Client-side safety net: if it's past today's configured open time, there's no poll,
  // and the user has privileges, auto-open once using a resilient fallback (prevents hanging state).
  useEffect(() => {
    const canAuto = (role==='admin' || role==='manager' || (user?.email?.toLowerCase?.() === 'nimnada@ideahub.lk'));
    if (!user || !canAuto) return;
    if (attemptedAutoOpenRef.current) return;
    if (!todayOpenAt || !todayCloseAt) return;
    const now = Date.now();
    const withinWindow = now >= todayOpenAt && now < todayCloseAt;
    if (withinWindow && !poll && !calling) {
      attemptedAutoOpenRef.current = true;
      (async () => {
        try {
          setCalling(true);
          // Use the fallback which creates locally first, or times out the callable and retries
          const { openTodayPollWithFallback } = await import('../lib/api');
          await openTodayPollWithFallback();
        } catch {/* ignore */} finally { setCalling(false); }
      })();
    }
  }, [user, role, poll, todayOpenAt, todayCloseAt, calling]);

  if (loading) return (
    <div className="p-8 flex flex-col items-center gap-3 animate-fade-in">
      <AppIcon size="lg" animatePulse className="shadow" />
      <div className="text-sm text-slate-500">Loading…</div>
    </div>
  );
  if (!user) return (
    <div className="p-4 space-y-6 animate-fade-in">
      {/* Hero + CTAs */}
      <div className="flex flex-col items-center text-center gap-4 py-4">
        <AppIcon size="xl" className="shadow-md" />
        <div className="space-y-2">
          <p className="text-base font-semibold">Welcome</p>
        </div>
        <div className="w-full max-w-sm grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button onClick={signInWithGoogle} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 text-white text-sm font-medium tap">
            <LogIn className="h-4 w-4" /> Log In
          </button>
          <button onClick={signInWithGoogle} className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium tap">
            <UserPlus className="h-4 w-4" /> Sign Up
          </button>
        </div>
        <p className="text-[11px] text-slate-500">New here? Signing up will create your account on first login.</p>
      </div>

      {/* Rules & Info */}
      <div className="grid gap-3 max-w-xl mx-auto">
        <Card>
          <CardHeader title="Sign-up rules" subtitle="Please read before joining" className="px-4 pt-4" />
          <ul className="px-4 pb-4 space-y-2 text-sm text-slate-700">
            <li className="flex items-start gap-2"><Mail className="h-4 w-4 mt-0.5 text-slate-500" /> Must use your @ideahub.lk Google account.</li>
            <li className="flex items-start gap-2"><ShieldCheck className="h-4 w-4 mt-0.5 text-slate-500" /> One account per person; be respectful and avoid spam.</li>
            <li className="flex items-start gap-2"><Clock className="h-4 w-4 mt-0.5 text-slate-500" /> Cast votes before the daily closing time.</li>
          </ul>
        </Card>
        <Card>
          <CardHeader title="About this app" subtitle="What you can do" className="px-4 pt-4" />
          <ul className="px-4 pb-4 space-y-2 text-sm text-slate-700">
            <li className="flex items-start gap-2"><Info className="h-4 w-4 mt-0.5 text-slate-500" /> Join lunch polls, see live activity, and view the shared funds ledger.</li>
            <li className="flex items-start gap-2"><Smartphone className="h-4 w-4 mt-0.5 text-slate-500" /> It’s a PWA — add it to your home screen for a native-like experience.</li>
          </ul>
          <CardFooter className="px-4 pb-1 text-[11px] text-slate-500">
            Created by <span className="font-medium">Nimnada Kavishwara</span> (<a className="underline" href="mailto:nimnada@ideahub.lk">nimnada@ideahub.lk</a>)
          </CardFooter>
        </Card>
      </div>

      {/* Dev emulator login removed */}
    </div>
  );

  const counts = poll?.counts || { brought:0, shared:0, single:0 };
  const calc = computeCalc(counts.brought, counts.shared, counts.single, poll?.adequacyPeoplePerPacket || 1.45);
  const now = nowTs;
  const closeAt = poll?.closeAt as number | undefined;
  const msLeft = closeAt ? Math.max(0, closeAt - now) : undefined;
  const minsLeft = msLeft!==undefined ? Math.floor(msLeft/60000) : undefined;
  const deliveredAt = (poll?.deliveredAt as number | undefined) || undefined;
  const tenMinAfterDelivered = deliveredAt ? (now - deliveredAt) > 10*60*1000 : false;
  // Always show poll card; we only disable voting in certain states below
  const isVotingDisabled = poll ? ['closed','ordered','en_route','delivered'].includes(poll.state) : false;

  return (
    <div className="p-4 space-y-5 animate-fade-in">
      {/* Minimal header user chip */}
      <div className="flex items-center gap-4 pb-2">
        <Avatar 
          src={user?.photoURL || undefined} 
          name={user?.displayName || user?.email || ''} 
          className="h-12 w-12 rounded-full shadow-md object-cover ring-2 ring-slate-100" 
          size={48} 
        />
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-[15px] leading-tight truncate text-slate-800">{user?.displayName}</p>
          <p className="text-xs text-slate-500 flex gap-2 items-center flex-wrap mt-0.5">
            <span className="truncate max-w-[180px]">{user?.email}</span>
            <span className="inline-block rounded-full bg-slate-200 px-2.5 py-0.5 text-[10px] uppercase tracking-wider font-medium text-slate-700">
              {claimsLoading ? 'loading…' : role || 'member'}
            </span>
          </p>
        </div>
      </div>

      {/* Tabs */}
  <div className="flex items-center justify-between">
        <Segmented
          value={tab}
          onChange={(v)=> setTab(v as any)}
          options={[
    { value:'poll', label:'Poll' },
    { value:'ledger', label:'Ledger' },
    { value:'activity', label:'Activity' },
    { value:'timeline', label:'Timeline' },
    { value:'profile', label:'Profile' },
          ]}
        />
    {/* right-side quick button removed – Timeline now a tab */}
      </div>

  {/* Quick links removed (redundant with bottom nav) */}

      {/* Tab content */}
    {tab==='poll' && (
        <div className="space-y-4">
      {poll ? (
            <>
              {(
                <PollCard
                  brought={counts.brought}
                  shared={counts.shared}
                  single={counts.single}
                  ratio={poll?.adequacyPeoplePerPacket || 1.45}
                  minsLeft={minsLeft}
                  state={poll?.state}
                  appliedSharedPackets={poll?.calc?.appliedSharedPackets}
                  dateLabel={new Date().toLocaleDateString(undefined,{weekday:'short', day:'2-digit', month:'short', year:'numeric'})}
                />
              )}
              <div
                onPointerDown={() => { if (pressTimer.current) window.clearTimeout(pressTimer.current); pressTimer.current = window.setTimeout(()=> setShowFullTimeline(true), 500); }}
                onPointerUp={() => { if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } }}
                onPointerCancel={() => { if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } }}
                onPointerLeave={() => { if (pressTimer.current) { window.clearTimeout(pressTimer.current); pressTimer.current = null; } }}
                className="active:opacity-80"
              >
                <Timeline state={poll.state} openTime={poll.openAt} closeTime={poll.closeAt} compact />
              </div>
              {minsLeft!==undefined && (poll.state==='open' || poll.state==='closing_soon') && (
                <div className="text-[11px] text-slate-600">{minsLeft===0? 'Closing now' : `Closes in ${minsLeft} min`}</div>
              )}
              <MyResponse pollId={poll.id} />
              {(
                isVotingDisabled ? (
                  <div className="card p-3 text-[12px] text-slate-600">
                    <div>
                      {poll.state==='closed' && 'Poll is closed for today.'}
                      {poll.state==='ordered' && 'Order has been placed. Voting is now closed.'}
                      {poll.state==='en_route' && 'Order is en route. Voting is closed.'}
                      {poll.state==='delivered' && 'Delivered. Voting is closed.'}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-1">Need a change? Please contact the manager.</div>
                  </div>
                ) : (
                  <VoteForm pollId={poll.id} shopId={poll.shopId} />
                )
              )}
            </>
          ) : (
            <div className="space-y-3">
              <Card>
                <CardHeader title="No poll yet" subtitle="We'll notify you when today's lunch poll opens." />
                {(() => {
                  const now = nowTs;
                  const showNext = (nextStartAt && (
                    (todayOpenAt !== null && now < todayOpenAt) ||
                    (todayCloseAt !== null && now >= todayCloseAt)
                  ));
                  return showNext ? (
                    <div className="text-[12px] text-slate-600">Next poll: {new Date(nextStartAt!).toLocaleString(undefined, { weekday:'short', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}</div>
                  ) : null;
                })()}
                {(role==='admin' || role==='manager') && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button disabled={calling}
                      onClick={async ()=>{
                        try { 
                          setCalling(true); 
                          setErrorMsg(null);
                          await openTodayPollWithFallback(); 
                        } catch (e: any) {
                          // Expected error: day already finalized - show user-friendly message in UI
                          setErrorMsg(e?.message || 'Failed to open poll');
                        } finally { 
                          setCalling(false); 
                        }
                      }}
                      className="inline-flex items-center px-3 py-1.5 rounded bg-emerald-600 text-white text-xs"
                    >Open today's poll</button>
                    <button disabled={calling}
                      onClick={async ()=>{
                        try { 
                          setCalling(true); 
                          setErrorMsg(null);
                          await startQuickPollWithFallback(30); 
                        } catch (e: any) {
                          // Expected error: day already finalized - show user-friendly message in UI
                          setErrorMsg(e?.message || 'Failed to start quick poll');
                        } finally { 
                          setCalling(false); 
                        }
                      }}
                      className="inline-flex items-center px-3 py-1.5 rounded bg-slate-900 text-white text-xs"
                    >Start quick 30 min poll</button>
                  </div>
                )}
                {calling && <div className="mt-2 text-[11px] text-slate-500">Opening…</div>}
                {errorMsg && <div className="mt-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded px-3 py-2 whitespace-pre-line leading-relaxed">{errorMsg}</div>}
              </Card>
            </div>
          )}
        </div>
      )}

      {tab==='ledger' && (
        <div className="space-y-3">
          <LedgerSummary />
        </div>
      )}

  {tab==='activity' && poll && (
        <div className="space-y-4">
          <div className="space-y-2">
            <h4 className="text-sm font-semibold">Live Responses</h4>
    <VotesStream pollId={poll.id} state={poll.state} finalizedAt={(poll as any).finalizedAt || null} />
          </div>
          {/* suggestion removed for cleaner UI */}
        </div>
      )}

  {tab==='timeline' && (
        <div className="space-y-3">
          <div className="space-y-2">
            <div className="flex items-center gap-2">
              <h4 className="text-sm font-semibold">Today's Timeline</h4>
              {poll?.state==='delivered' && (poll as any)?.finalizedAt && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Day finalized</span>
              )}
            </div>
            <Timeline state={poll?.state} openTime={poll?.openAt} closeTime={poll?.closeAt} />
          </div>
        </div>
      )}

      {tab==='profile' && (
        <div className="space-y-3">
          <Card>
            <CardHeader title="Profile" subtitle={user?.email || ''} />
            <div className="text-sm font-medium">{user?.displayName}</div>
            <div className="text-[11px] text-slate-600 mt-1 capitalize">Role: {claimsLoading? '…' : (role || 'user')}</div>
            <div className="flex gap-2 mt-3">
              <button onClick={signOutUser} className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-rose-600 text-white text-xs">
                {/* Sign out icon */}
                <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="h-3.5 w-3.5"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="M10 17l5-5-5-5"/><path d="M15 12H3"/></svg>
                Sign Out
              </button>
            </div>
          </Card>
        </div>
      )}

      {showFullTimeline && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end" onClick={()=>setShowFullTimeline(false)}>
          <div className="bg-white rounded-t-2xl p-4 w-full" onClick={e=>e.stopPropagation()}>
            <div className="flex items-center mb-3">
              <div className="mx-auto h-1.5 w-12 rounded-full bg-slate-300" />
            </div>
            <div className="flex items-center gap-2 mb-2">
              <h3 className="text-sm font-semibold">Today's Timeline</h3>
              {poll?.state==='delivered' && (poll as any)?.finalizedAt && (
                <span className="text-[10px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">Day finalized</span>
              )}
            </div>
            <Timeline state={poll?.state} openTime={poll?.openAt} closeTime={poll?.closeAt} />
            <button onClick={()=>setShowFullTimeline(false)} className="mt-4 w-full px-4 py-2 rounded bg-slate-900 text-white">Close</button>
          </div>
        </div>
      )}
    </div>
  );
};
