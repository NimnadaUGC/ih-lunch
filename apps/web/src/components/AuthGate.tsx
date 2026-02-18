import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { initFirebase, auth, signInWithGoogle, signOutUser, db } from '../lib/firebase';
import { listenTodayPoll, openTodayPollWithFallback, startQuickPollWithFallback } from '../lib/api';
import { VoteForm } from './VoteForm';
import { PollCard } from './PollCard';
import { initMessaging } from '../lib/firebase';
import { Timeline } from './Timeline';
import { httpsCallable } from 'firebase/functions';
import { addDoc, collection, doc, getDoc, onSnapshot, orderBy, query, limit, serverTimestamp, setDoc, updateDoc, writeBatch } from 'firebase/firestore';
import { functionsClient } from '../lib/firebase';
// (dev-only emulator login removed)
import { useAuthRole } from '../lib/auth';
import VotesStream from './VotesStream';
import LedgerSummary from './LedgerSummary';
import MyResponse from './MyResponse';
import { Segmented } from './ui/Segmented';
import { Card, CardHeader, CardFooter } from './ui/Card';
import { History as HistoryIcon, Wallet, Users, BarChart3, Settings2, Bell, LogOut, User, LogIn, UserPlus, ShieldCheck, Clock, Smartphone, Mail, Info, ChevronLeft, ChevronRight, X, Send, Megaphone, PackagePlus, Check, Lock } from 'lucide-react';
import { Link } from 'react-router-dom';
import AppIcon from './ui/AppIcon';
import Avatar from './ui/Avatar';

initFirebase();

const OWNER_EMAIL = ((import.meta.env.VITE_OWNER_EMAIL as string | undefined) || 'nimnada@ideahub.lk').toLowerCase();
const isAllowedEmail = (email?: string | null) => {
  const normalized = (email || '').toLowerCase();
  return normalized.endsWith('@ideahub.lk') || normalized === OWNER_EMAIL;
};

const RULES_PREVIEW_SLIDES = [
  { icon: Mail, title: 'Use your @ideahub.lk account', body: 'Sign in with your official IdeaHub Google account to continue.' },
  { icon: ShieldCheck, title: 'One account per person', body: 'Keep things respectful and avoid spam or fake accounts.' },
  { icon: Clock, title: 'Vote before closing time', body: 'Submit or update your vote before the daily poll closes.' },
];

const RULES_JOURNEY_SLIDES = [
  { icon: LogIn, title: 'Step 1 — Sign in', body: 'Tap Log In or Sign Up and choose your @ideahub.lk Google account.' },
  { icon: ShieldCheck, title: 'Step 2 — Eligibility check', body: 'Only authorized IdeaHub-domain accounts are allowed into the app.' },
  { icon: User, title: 'Step 3 — Profile setup', body: 'Your user profile is created automatically on first successful login.' },
  { icon: Clock, title: 'Step 4 — Daily participation', body: 'Cast your lunch preference before the poll deadline each day.' },
  { icon: Bell, title: 'Step 5 — Stay updated', body: 'Enable notifications to get reminders and status updates quickly.' },
];

const ABOUT_HIGHLIGHTS = [
  { icon: Users, text: 'Join lunch polls with your team in seconds.' },
  { icon: Wallet, text: 'Track shared fund movements transparently.' },
  { icon: Smartphone, text: 'Install as a PWA for quick mobile access.' },
];

const ABOUT_JOURNEY_SLIDES = [
  { icon: Info, title: 'What this app does', body: 'IdeaHub Lunch streamlines daily lunch planning, ordering flow, and participation.' },
  { icon: Users, title: 'Live team participation', body: 'Users can vote, update responses, and see the latest poll activity in one place.' },
  { icon: Wallet, title: 'Funds visibility', body: 'The ledger and summaries keep costs, collections, and balances clear for everyone.' },
  { icon: Smartphone, title: 'Built for mobile', body: 'The app is optimized for phone usage and can be installed like a native app.' },
];

export const AuthGate: React.FC = () => {
  const [user, setUser] = useState<import('firebase/auth').User | null>(null);
  const [loading, setLoading] = useState(true);
  const [poll, setPoll] = useState<any | null>(null);
  const { role, claimsLoading, refreshRole } = useAuthRole(user);
  const [fcmToken, setFcmToken] = useState<string| null>(null);
  const [msg, setMsg] = useState<any|null>(null);
  const [notificationPermission, setNotificationPermission] = useState<NotificationPermission | 'unsupported'>('default');
  const [notificationBusy, setNotificationBusy] = useState(false);
  const [showPermissionPrompt, setShowPermissionPrompt] = useState(false);
  const [inboxNotifications, setInboxNotifications] = useState<any[]>([]);
  const [elevateStatus,setElevateStatus] = useState<string>('');
  const [showFullTimeline, setShowFullTimeline] = useState(false);
  const [tab, setTab] = useState<'poll'|'ledger'|'activity'|'timeline'|'profile'>('poll');
  const [activityView, setActivityView] = useState<'live'|'notify'|'chat'>('live');
  const [nowTs, setNowTs] = useState(Date.now());
  const pressTimer = useRef<number | null>(null);
  const [nextStartAt, setNextStartAt] = useState<number | null>(null);
  const [todayOpenAt, setTodayOpenAt] = useState<number | null>(null);
  const [todayCloseAt, setTodayCloseAt] = useState<number | null>(null);
  const [calling, setCalling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [rulesPreviewIndex, setRulesPreviewIndex] = useState(0);
  const [aboutPreviewIndex, setAboutPreviewIndex] = useState(0);
  const [learnMoreModal, setLearnMoreModal] = useState<null | 'rules' | 'about'>(null);
  const [rulesJourneyIndex, setRulesJourneyIndex] = useState(0);
  const [aboutJourneyIndex, setAboutJourneyIndex] = useState(0);
  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [requests, setRequests] = useState<any[]>([]);
  const [messages, setMessages] = useState<any[]>([]);
  const [chatText, setChatText] = useState('');
  const [announceText, setAnnounceText] = useState('');
  const [requestText, setRequestText] = useState('');
  const [requestMinutes, setRequestMinutes] = useState(10);
  const [requestPackets, setRequestPackets] = useState(1);
  const attemptedAutoOpenRef = useRef(false);
  const ownerEnsureAttemptRef = useRef(false);
  const isIdeahubUser = isAllowedEmail(user?.email);
  const unreadNotificationCount = inboxNotifications.filter((n) => !n?.isRead).length;

  useEffect(() => {
    if (user) return;
    const rulesTimer = window.setInterval(() => {
      setRulesPreviewIndex((prev) => (prev + 1) % RULES_PREVIEW_SLIDES.length);
    }, 3800);
    const aboutTimer = window.setInterval(() => {
      setAboutPreviewIndex((prev) => (prev + 1) % ABOUT_HIGHLIGHTS.length);
    }, 4200);
    return () => {
      window.clearInterval(rulesTimer);
      window.clearInterval(aboutTimer);
    };
  }, [user]);

  useEffect(() => {
    if (!learnMoreModal) return;
    const id = window.setInterval(() => {
      if (learnMoreModal === 'rules') {
        setRulesJourneyIndex((prev) => (prev + 1) % RULES_JOURNEY_SLIDES.length);
      } else {
        setAboutJourneyIndex((prev) => (prev + 1) % ABOUT_JOURNEY_SLIDES.length);
      }
    }, 4500);
    return () => window.clearInterval(id);
  }, [learnMoreModal]);

  useEffect(() => {
    if (!learnMoreModal) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [learnMoreModal]);

  useEffect(() => {
    const unsub = auth.onAuthStateChanged(u => {
      if (u && !isAllowedEmail(u.email)) {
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

  useEffect(() => {
    if (!poll?.id) { setAnnouncements([]); setRequests([]); setMessages([]); return; }
    const annRef = query(collection(db, 'polls', poll.id, 'activity_announcements'), orderBy('createdAt', 'desc'), limit(10));
    const reqRef = query(collection(db, 'polls', poll.id, 'activity_requests'), orderBy('createdAt', 'desc'), limit(25));
    const msgRef = query(collection(db, 'polls', poll.id, 'activity_messages'), orderBy('createdAt', 'desc'), limit(50));
    const unsubAnn = onSnapshot(annRef, snap => {
      setAnnouncements(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubReq = onSnapshot(reqRef, snap => {
      setRequests(snap.docs.map(d => ({ id: d.id, ...d.data() })));
    });
    const unsubMsg = onSnapshot(msgRef, snap => {
      const list = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      setMessages(list.reverse());
    });
    return () => { unsubAnn(); unsubReq(); unsubMsg(); };
  }, [poll?.id]);

  useEffect(() => {
    if (tab !== 'activity') return;
    setActivityView(poll?.id ? 'live' : 'notify');
  }, [tab, poll?.id]);

  useEffect(() => {
    if (!user || !isIdeahubUser) {
      setInboxNotifications([]);
      return;
    }
    const ref = query(collection(db, 'users', user.uid, 'notifications'), orderBy('createdAtMs', 'desc'), limit(40));
    const unsub = onSnapshot(ref, (snap) => {
      setInboxNotifications(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
    return () => unsub();
  }, [user?.uid, isIdeahubUser]);

  useEffect(() => {
    if (!user || !isIdeahubUser) {
      setFcmToken(null);
      setNotificationPermission('default');
      setShowPermissionPrompt(false);
      return;
    }
    (async () => {
      const support = await initMessaging({
        requestPermission: false,
        registerHandler: (payload) => setMsg(payload),
      });
      setFcmToken(support.token);
      setNotificationPermission(support.permission);
      const dismissed = localStorage.getItem('notif_prompt_dismissed') === '1';
      if (support.permission === 'default' && !dismissed) setShowPermissionPrompt(true);
    })();
  }, [user?.uid, isIdeahubUser]);

  useEffect(() => {
    const onSwMessage = (event: MessageEvent<any>) => {
      if (event?.data?.type === 'OPEN_ACTIVITY') {
        setTab('activity');
        setActivityView('notify');
      }
    };
    if (typeof navigator !== 'undefined' && navigator.serviceWorker) {
      navigator.serviceWorker.addEventListener('message', onSwMessage as any);
      return () => navigator.serviceWorker.removeEventListener('message', onSwMessage as any);
    }
    return;
  }, []);

  const enablePushNotifications = async () => {
    setNotificationBusy(true);
    try {
      const result = await initMessaging({
        requestPermission: true,
        registerHandler: (payload) => setMsg(payload),
      });
      setNotificationPermission(result.permission);
      setFcmToken(result.token);
      if (result.permission === 'granted') {
        setShowPermissionPrompt(false);
      }
    } finally {
      setNotificationBusy(false);
    }
  };

  const dismissPermissionPrompt = () => {
    localStorage.setItem('notif_prompt_dismissed', '1');
    setShowPermissionPrompt(false);
  };

  const markAllNotificationsRead = async () => {
    if (!user || !unreadNotificationCount) return;
    const batch = writeBatch(db);
    inboxNotifications.filter((n) => !n?.isRead).forEach((item) => {
      batch.update(doc(db, 'users', user.uid, 'notifications', item.id), {
        isRead: true,
        readAt: Date.now(),
      });
    });
    await batch.commit();
  };

  const isManager = role === 'admin' || role === 'manager';
  const pollEndAt = Number(poll?.deliveredAt || poll?.closeAt || 0) || Date.now();
  const expiresAt = new Date(pollEndAt + 24 * 60 * 60 * 1000);
  const isReadOnly = !!poll && poll.state === 'delivered';
  const canChat = !!poll && !isReadOnly;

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
    if (user.email.toLowerCase() !== OWNER_EMAIL) return;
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
    const canAuto = (role==='admin' || role==='manager' || (user?.email?.toLowerCase?.() === OWNER_EMAIL));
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
          <div className="mx-4 border-t border-slate-200" />
          {(() => {
            const slide = RULES_PREVIEW_SLIDES[rulesPreviewIndex];
            const Icon = slide.icon;
            return (
              <div className="px-4 pb-4 pt-3 space-y-3">
                <div className="rounded-xl border border-emerald-100 bg-emerald-50/60 p-3">
                  <div className="flex items-start gap-3">
                    <div className="h-9 w-9 rounded-full bg-white border border-emerald-200 flex items-center justify-center shrink-0">
                      <Icon className="h-4.5 w-4.5 text-emerald-700" />
                    </div>
                    <div className="min-w-0">
                      <div className="text-sm font-semibold text-slate-800">{slide.title}</div>
                      <div className="text-[12px] text-slate-600 mt-1">{slide.body}</div>
                    </div>
                  </div>
                </div>
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-1.5">
                    {RULES_PREVIEW_SLIDES.map((_, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setRulesPreviewIndex(idx)}
                        className={`h-1.5 rounded-full transition-all ${idx === rulesPreviewIndex ? 'w-4 bg-emerald-600' : 'w-1.5 bg-slate-300'}`}
                        aria-label={`Go to rule ${idx + 1}`}
                      />
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => { setRulesJourneyIndex(0); setLearnMoreModal('rules'); }}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs ml-auto"
                  >
                    Learn More <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            );
          })()}
        </Card>
        <Card>
          <CardHeader title="About this app" subtitle="Quick overview" className="px-4 pt-4" />
          <div className="mx-4 border-t border-slate-200" />
          <div className="px-4 pb-3 pt-3 space-y-3">
            <p className="text-sm text-slate-700">IdeaHub Lunch helps teams vote fast, track order flow, and keep shared lunch funds clear.</p>
            {(() => {
              const item = ABOUT_HIGHLIGHTS[aboutPreviewIndex];
              const Icon = item.icon;
              return (
                <div className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 flex items-center gap-2.5">
                  <Icon className="h-4 w-4 text-slate-600" />
                  <span className="text-[12px] text-slate-700">{item.text}</span>
                </div>
              );
            })()}
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
              <div className="flex items-center gap-1.5">
                {ABOUT_HIGHLIGHTS.map((_, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setAboutPreviewIndex(idx)}
                    className={`h-1.5 rounded-full transition-all ${idx === aboutPreviewIndex ? 'w-4 bg-slate-700' : 'w-1.5 bg-slate-300'}`}
                    aria-label={`Go to app highlight ${idx + 1}`}
                  />
                ))}
              </div>
              <button
                type="button"
                onClick={() => { setAboutJourneyIndex(0); setLearnMoreModal('about'); }}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-md bg-slate-900 text-white text-xs ml-auto"
              >
                Learn More <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
          <div className="mx-4 border-t border-slate-200" />
          <CardFooter className="px-4 py-3 text-[11px] text-slate-500">
            Created by <span className="font-medium">Nimnada Kavishwara</span> (<a className="underline" href="mailto:nimnada@ideahub.lk">nimnada@ideahub.lk</a>)
          </CardFooter>
        </Card>
      </div>

      {learnMoreModal && typeof document !== 'undefined' && createPortal(
        <div className="fixed inset-0 z-[1000] bg-slate-950/70 backdrop-blur-sm flex items-end md:items-center justify-center px-2 pt-2 pb-[calc(env(safe-area-inset-bottom)+74px)] sm:px-3 md:p-4 md:pb-4">
          <div className="w-full max-w-xl h-[58dvh] max-h-[calc(100dvh-116px)] md:h-auto md:max-h-[88dvh] bg-white rounded-2xl border border-slate-200 flex flex-col overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 flex items-center justify-between shrink-0">
              <div>
                <div className="text-sm font-semibold text-slate-900">
                  {learnMoreModal === 'rules' ? 'Sign-up Rules Journey' : 'About IdeaHub Lunch'}
                </div>
                <div className="text-[11px] text-slate-500">
                  Auto-rotating guide • swipe mindset, tap controls
                </div>
              </div>
              <button
                type="button"
                onClick={() => setLearnMoreModal(null)}
                className="h-8 w-8 inline-flex items-center justify-center rounded-md border border-slate-200 text-slate-600"
                aria-label="Close learn more"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {(() => {
              const isRules = learnMoreModal === 'rules';
              const slides = isRules ? RULES_JOURNEY_SLIDES : ABOUT_JOURNEY_SLIDES;
              const index = isRules ? rulesJourneyIndex : aboutJourneyIndex;
              const setIndex = (next: number) => {
                if (isRules) setRulesJourneyIndex(next);
                else setAboutJourneyIndex(next);
              };
              const slide = slides[index];
              const Icon = slide.icon;
              return (
                <div className="flex-1 min-h-0 overflow-y-auto px-4 py-3">
                  <div className="rounded-2xl border border-slate-200 bg-gradient-to-b from-white to-slate-50 p-3 sm:p-4 min-h-[220px] sm:min-h-[280px] flex flex-col justify-center">
                    <div className="mx-auto h-14 w-14 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                      <Icon className="h-7 w-7" />
                    </div>
                    <div className="mt-4 text-center text-lg sm:text-xl font-semibold text-slate-900">{slide.title}</div>
                    <div className="mt-2 text-center text-sm sm:text-base text-slate-600 leading-relaxed max-w-md mx-auto">{slide.body}</div>
                  </div>

                  <div className="mt-3 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIndex((index - 1 + slides.length) % slides.length)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-md border border-slate-300 text-xs text-slate-700"
                    >
                      <ChevronLeft className="h-3.5 w-3.5" /> Prev
                    </button>
                    <div className="flex items-center gap-1.5">
                      {slides.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => setIndex(idx)}
                          className={`h-1.5 rounded-full transition-all ${idx === index ? 'w-5 bg-emerald-600' : 'w-1.5 bg-slate-300'}`}
                          aria-label={`Go to slide ${idx + 1}`}
                        />
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setIndex((index + 1) % slides.length)}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-md border border-slate-300 text-xs text-slate-700"
                    >
                      Next <ChevronRight className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>,
        document.body
      )}

      {/* Dev emulator login removed */}
    </div>
  );

  const counts = poll?.counts || { brought:0, shared:0, single:0 };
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
              {claimsLoading ? 'loading…' : role || 'user'}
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
    { value:'activity', label: unreadNotificationCount > 0 ? `Activity (${unreadNotificationCount})` : 'Activity' },
    { value:'timeline', label:'Timeline' },
    { value:'profile', label:'Profile' },
          ]}
        />
    {/* right-side quick button removed – Timeline now a tab */}
      </div>

      {showPermissionPrompt && (
        <Card className="space-y-2 border-emerald-200 bg-emerald-50/40">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-semibold text-slate-800">Enable push notifications</p>
              <p className="text-[12px] text-slate-600">Get poll reminders and status updates in your mobile notification tray.</p>
            </div>
            <Bell className="h-5 w-5 text-emerald-700" />
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={notificationBusy}
              onClick={enablePushNotifications}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1.5 text-xs text-white disabled:opacity-60"
            >
              Enable
            </button>
            <button
              type="button"
              onClick={dismissPermissionPrompt}
              className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-white px-3 py-1.5 text-xs text-slate-700"
            >
              Not now
            </button>
          </div>
        </Card>
      )}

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
                  lockedPackets={poll?.lockedPackets}
                  calc={poll?.calc || null}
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

  {tab==='activity' && (
        <div className="space-y-4">
          <Segmented
            value={activityView}
            onChange={(v)=> setActivityView(v as any)}
            options={poll ? [
              { value:'live', label:'Live' },
              { value:'notify', label:'Notifications' },
              { value:'chat', label:'Chat' }
            ] : [
              { value:'notify', label:'Notifications' }
            ]}
            className="w-full justify-between gap-1 bg-slate-50 p-1.5"
            itemClassName="flex-1"
            inactiveClassName="text-slate-700 hover:bg-white"
            activeClassName="bg-emerald-600 text-white"
          />

          {activityView === 'live' && poll && (
            <div className="space-y-2">
              <h4 className="text-sm font-semibold">Live Responses</h4>
              <VotesStream pollId={poll.id} state={poll.state} finalizedAt={(poll as any).finalizedAt || null} />
            </div>
          )}

          {activityView === 'notify' && (
            <Card className="space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm font-semibold">Notifications</p>
                  <p className="text-[11px] text-slate-500">Push + in-app inbox</p>
                </div>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Beta</span>
              </div>
              <div className="rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                <div>
                  Push status: <span className="font-medium capitalize">{notificationPermission}</span>
                  {fcmToken ? ' • token linked' : ''}
                </div>
                <div className="flex gap-2">
                  {notificationPermission !== 'granted' && (
                    <button
                      type="button"
                      onClick={enablePushNotifications}
                      disabled={notificationBusy}
                      className="rounded border border-emerald-300 bg-emerald-600 px-2 py-1 text-[11px] text-white disabled:opacity-60"
                    >
                      Enable push
                    </button>
                  )}
                  {unreadNotificationCount > 0 && (
                    <button
                      type="button"
                      onClick={markAllNotificationsRead}
                      className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] text-slate-700"
                    >
                      Mark all read
                    </button>
                  )}
                </div>
              </div>
              <div className="space-y-2 text-[12px]">
                {poll && (
                  <div className="flex items-center gap-2 rounded border border-slate-200 bg-slate-50 px-3 py-2">
                    <Bell className="h-4 w-4 text-slate-500" />
                    <div className="text-slate-700">
                      {poll.state === 'open' && `Poll is open until ${new Date(poll.closeAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.`}
                      {poll.state === 'closing_soon' && `Poll is closing soon (${new Date(poll.closeAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}).`}
                      {poll.state === 'closed' && 'Poll is closed. Waiting on order updates.'}
                      {poll.state === 'ordered' && 'Order placed. Awaiting pickup.'}
                      {poll.state === 'en_route' && 'Order is en route.'}
                      {poll.state === 'delivered' && 'Order delivered. Activity is read-only.'}
                    </div>
                  </div>
                )}
                {msg && (
                  <div className="rounded border border-emerald-200 bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800">
                    Foreground push received: {msg?.notification?.title || msg?.data?.eventType || 'New update'}
                  </div>
                )}
                {inboxNotifications.length === 0 && (
                  <div className="text-[11px] text-slate-500">No notifications yet.</div>
                )}
                {inboxNotifications.map((note) => (
                  <div key={note.id} className={`flex items-start gap-2 rounded border px-3 py-2 ${note.isRead ? 'border-slate-200 bg-white' : 'border-emerald-200 bg-emerald-50/50'}`}>
                    <Bell className="h-4 w-4 text-slate-500 mt-0.5" />
                    <div className="min-w-0 flex-1 text-slate-700">
                      <div className="flex items-center justify-between gap-2">
                        <div className="text-[12px] font-medium truncate">{note.title || 'Notification'}</div>
                        {!note.isRead && <span className="text-[10px] rounded-full bg-emerald-600 px-1.5 py-0.5 text-white">new</span>}
                      </div>
                      <div className="text-[11px] mt-0.5">{note.body || ''}</div>
                      <div className="text-[10px] text-slate-500 mt-1">{note.createdAtMs ? new Date(note.createdAtMs).toLocaleString() : ''}</div>
                    </div>
                    {!note.isRead && user && (
                      <button
                        type="button"
                        className="text-[10px] rounded border border-slate-300 px-1.5 py-0.5 text-slate-700"
                        onClick={async () => {
                          await updateDoc(doc(db, 'users', user.uid, 'notifications', note.id), { isRead: true, readAt: Date.now() });
                        }}
                      >
                        Read
                      </button>
                    )}
                  </div>
                ))}
                {announcements.map(note => (
                  <div key={note.id} className="flex items-start gap-2 rounded border border-slate-200 bg-white px-3 py-2">
                    <Megaphone className="h-4 w-4 text-slate-500 mt-0.5" />
                    <div className="text-slate-700">
                      <div className="text-[11px] text-slate-500">{note.authorName || 'Announcement'}</div>
                      <div>{note.message}</div>
                    </div>
                  </div>
                ))}
              </div>
              {isManager && poll && (
                <div className="flex flex-col sm:flex-row gap-2">
                  <input
                    value={announceText}
                    onChange={e=>setAnnounceText(e.target.value)}
                    className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-[12px]"
                    placeholder="Post an announcement to everyone"
                  />
                  <button
                    type="button"
                    onClick={async () => {
                      if (!announceText.trim()) return;
                      try {
                        await addDoc(collection(db, 'polls', poll.id, 'activity_announcements'), {
                          message: announceText.trim(),
                          authorId: user?.uid || null,
                          authorName: user?.displayName || user?.email || 'Manager',
                          createdAt: serverTimestamp(),
                          expiresAt,
                        });
                        setAnnounceText('');
                      } finally { /* ignore */ }
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-md bg-slate-900 text-white px-3 py-2 text-[12px]"
                  >
                    <Megaphone className="h-3.5 w-3.5" /> Post
                  </button>
                </div>
              )}
            </Card>
          )}

          {activityView === 'chat' && poll && (
            <>
              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">Requests</p>
                    <p className="text-[11px] text-slate-500">Ask managers for help</p>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Beta</span>
                </div>
                <div className="grid gap-2 text-[12px]">
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 disabled:cursor-not-allowed"
                      onClick={async () => {
                        if (!poll) return;
                        try {
                          await addDoc(collection(db, 'polls', poll.id, 'activity_requests'), {
                            type: 'extension',
                            minutes: requestMinutes,
                            message: `Request extend poll by ${requestMinutes} min`,
                            authorId: user?.uid || null,
                            authorName: user?.displayName || user?.email || 'User',
                            createdAt: serverTimestamp(),
                            status: 'open',
                            expiresAt,
                          });
                        } finally { /* ignore */ }
                      }}
                    >
                      <div className="text-[11px] text-slate-500">Extension</div>
                      <div className="font-medium">Extend by {requestMinutes} min</div>
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 disabled:cursor-not-allowed"
                      onClick={async () => {
                        if (!poll) return;
                        try {
                          await addDoc(collection(db, 'polls', poll.id, 'activity_requests'), {
                            type: 'packets',
                            packets: requestPackets,
                            message: `Request +${requestPackets} shared packets (lock via Chat)`,
                            authorId: user?.uid || null,
                            authorName: user?.displayName || user?.email || 'User',
                            createdAt: serverTimestamp(),
                            status: 'open',
                            expiresAt,
                          });
                        } finally { /* ignore */ }
                      }}
                    >
                      <div className="text-[11px] text-slate-500">Additional packets</div>
                      <div className="font-medium">Add +{requestPackets}</div>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 disabled:cursor-not-allowed"
                      onClick={async () => {
                        if (!poll) return;
                        try {
                          await addDoc(collection(db, 'polls', poll.id, 'activity_requests'), {
                            type: 'lock_packets',
                            packets: requestPackets,
                            message: `Request lock +${requestPackets} shared packets (won't be lost on vote changes)`,
                            authorId: user?.uid || null,
                            authorName: user?.displayName || user?.email || 'User',
                            createdAt: serverTimestamp(),
                            status: 'open',
                            expiresAt,
                          });
                        } finally { /* ignore */ }
                      }}
                    >
                      <div className="text-[11px] text-slate-500">Lock-in packets</div>
                      <div className="font-medium">Lock +{requestPackets}</div>
                    </button>
                    <button
                      type="button"
                      disabled={isReadOnly}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 disabled:cursor-not-allowed"
                      onClick={async () => {
                        if (!poll) return;
                        try {
                          await addDoc(collection(db, 'polls', poll.id, 'activity_requests'), {
                            type: 'change_vote',
                            message: 'Request change vote after close',
                            authorId: user?.uid || null,
                            authorName: user?.displayName || user?.email || 'User',
                            createdAt: serverTimestamp(),
                            status: 'open',
                            expiresAt,
                          });
                        } finally { /* ignore */ }
                      }}
                    >
                      <div className="text-[11px] text-slate-500">Change vote</div>
                      <div className="font-medium">Request edit</div>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={isReadOnly}
                      className="rounded-md border border-slate-200 bg-white px-3 py-2 text-left disabled:opacity-60 disabled:cursor-not-allowed"
                      onClick={async () => {
                        if (!poll || !requestText.trim()) return;
                        try {
                          await addDoc(collection(db, 'polls', poll.id, 'activity_requests'), {
                            type: 'other',
                            message: requestText.trim(),
                            authorId: user?.uid || null,
                            authorName: user?.displayName || user?.email || 'User',
                            createdAt: serverTimestamp(),
                            status: 'open',
                            expiresAt,
                          });
                          setRequestText('');
                        } finally { /* ignore */ }
                      }}
                    >
                      <div className="text-[11px] text-slate-500">Other</div>
                      <div className="font-medium">Send message</div>
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                      <div className="text-[11px] text-slate-500">Minutes</div>
                      <input type="number" min={1} max={60} value={requestMinutes} onChange={e=>setRequestMinutes(Math.max(1, Math.min(60, Number(e.target.value)||1)))} className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-[12px] disabled:bg-slate-100" disabled={isReadOnly} />
                    </div>
                    <div className="rounded-md border border-slate-200 bg-white px-3 py-2">
                      <div className="text-[11px] text-slate-500">Packets</div>
                      <input type="number" min={1} max={20} value={requestPackets} onChange={e=>setRequestPackets(Math.max(1, Math.min(20, Number(e.target.value)||1)))} className="mt-1 w-full rounded border border-slate-200 px-2 py-1 text-[12px] disabled:bg-slate-100" disabled={isReadOnly} />
                    </div>
                  </div>
                  <input
                    value={requestText}
                    onChange={e=>setRequestText(e.target.value)}
                    className="rounded-md border border-slate-300 px-3 py-2 text-[12px] disabled:bg-slate-100"
                    placeholder={isReadOnly ? 'Requests closed after delivery' : 'Other request message'}
                    disabled={isReadOnly}
                  />
                </div>
                <div className="space-y-2">
                  {requests.length === 0 && <div className="text-[11px] text-slate-500">No requests yet.</div>}
                  {requests.map(req => (
                    <div key={req.id} className="rounded border border-slate-200 bg-white px-3 py-2 text-[12px]">
                      <div className="flex items-center justify-between">
                        <div className="font-medium">{req.authorName || 'User'}</div>
                        <span className={`text-[10px] px-2 py-0.5 rounded-full ${req.status==='handled' ? 'bg-emerald-50 text-emerald-700 border border-emerald-200' : 'bg-slate-100 text-slate-700'}`}>{req.type}</span>
                      </div>
                      <div className="text-slate-600 mt-1">{req.message}</div>
                      {isManager && req.status !== 'handled' && (
                        <div className="mt-2 flex flex-wrap gap-2">
                          {req.type === 'extension' && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded bg-emerald-600 text-white px-2.5 py-1 text-[11px]"
                              onClick={async () => {
                                try {
                                  const fn = httpsCallable(functionsClient, 'extendPollClose');
                                  await fn({ pollId: poll.id, minutes: Number(req.minutes) || 10 });
                                  await updateDoc(doc(db, 'polls', poll.id, 'activity_requests', req.id), { status: 'handled', handledAt: Date.now(), handledBy: user?.uid || null });
                                } finally { /* ignore */ }
                              }}
                            >
                              <Clock className="h-3.5 w-3.5" /> Approve +{req.minutes || 10}m
                            </button>
                          )}
                          {req.type === 'packets' && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded bg-slate-900 text-white px-2.5 py-1 text-[11px]"
                              onClick={async () => {
                                const add = Math.max(1, Number(req.packets) || 1);
                                try {
                                  // Handle packet requests as locked packets so they persist across vote changes
                                  const pollSnap = await getDoc(doc(db, 'polls', poll.id));
                                  if (!pollSnap.exists()) return;
                                  const pollData = pollSnap.data() as any;
                                  const baseLocked = Number(pollData?.lockedPackets || 0);
                                  const newLocked = baseLocked + add;
                                  
                                  await updateDoc(doc(db, 'polls', poll.id), { 
                                    lockedPackets: newLocked,
                                    orderUpdatedAt: Date.now() 
                                  });
                                  await updateDoc(doc(db, 'polls', poll.id, 'activity_requests', req.id), { 
                                    status: 'handled', 
                                    handledAt: Date.now(), 
                                    handledBy: user?.uid || null 
                                  });
                                } catch (e) { console.error('Error adding packets', e); }
                              }}
                            >
                              <PackagePlus className="h-3.5 w-3.5" /> Add +{req.packets || 1}
                            </button>
                          )}
                          {req.type === 'lock_packets' && (
                            <button
                              type="button"
                              className="inline-flex items-center gap-1 rounded bg-violet-600 text-white px-2.5 py-1 text-[11px]"
                              onClick={async () => {
                                const add = Math.max(1, Number(req.packets) || 1);
                                try {
                                  // Get fresh poll data to ensure we have latest locked packets value
                                  const pollSnap = await getDoc(doc(db, 'polls', poll.id));
                                  if (!pollSnap.exists()) return;
                                  const pollData = pollSnap.data() as any;
                                  const baseLocked = Number(pollData?.lockedPackets || 0);
                                  const newLocked = baseLocked + add;
                                  
                                  await updateDoc(doc(db, 'polls', poll.id), { 
                                    lockedPackets: newLocked, 
                                    orderUpdatedAt: Date.now() 
                                  });
                                  await updateDoc(doc(db, 'polls', poll.id, 'activity_requests', req.id), { 
                                    status: 'handled', 
                                    handledAt: Date.now(), 
                                    handledBy: user?.uid || null 
                                  });
                                } catch (e) { console.error('Error locking packets', e); }
                              }}
                            >
                              <Lock className="h-3.5 w-3.5" /> Lock +{req.packets || 1}
                            </button>
                          )}
                          <button
                            type="button"
                            className="inline-flex items-center gap-1 rounded border border-slate-300 text-slate-700 px-2.5 py-1 text-[11px]"
                            onClick={async () => {
                              try {
                                await updateDoc(doc(db, 'polls', poll.id, 'activity_requests', req.id), { status: 'handled', handledAt: Date.now(), handledBy: user?.uid || null });
                              } finally { /* ignore */ }
                            }}
                          >
                            <Check className="h-3.5 w-3.5" /> Mark handled
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </Card>

              <Card className="space-y-3">
                <div className="flex items-center justify-between">
                  <div>
                    <p className="text-sm font-semibold">Chat</p>
                    <p className="text-[11px] text-slate-500">Simple poll chat (auto-cleanup)</p>
                  </div>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-50 text-amber-700 border border-amber-200">Beta</span>
                </div>
                {!canChat && (
                  <div className="text-[11px] text-slate-500">Chat closes after delivery. Messages auto-expire.</div>
                )}
                <div className="space-y-2 max-h-56 overflow-y-auto">
                  {messages.length === 0 && (
                    <div className="text-[11px] text-slate-500">No messages yet.</div>
                  )}
                  {messages.map(msg => (
                    <div key={msg.id} className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-[12px]">
                      <div className="text-[11px] text-slate-500">{msg.authorName || 'User'}</div>
                      <div className="text-slate-700">{msg.message}</div>
                    </div>
                  ))}
                </div>
                <div className="flex gap-2">
                  <input
                    value={chatText}
                    onChange={e=>setChatText(e.target.value)}
                    disabled={!canChat}
                    className="flex-1 rounded-md border border-slate-300 px-3 py-2 text-[12px] disabled:bg-slate-100"
                    placeholder={canChat ? 'Send a message...' : 'Chat is closed'}
                  />
                  <button
                    type="button"
                    disabled={!canChat || !chatText.trim()}
                    onClick={async () => {
                      if (!chatText.trim()) return;
                      try {
                        await addDoc(collection(db, 'polls', poll.id, 'activity_messages'), {
                          message: chatText.trim(),
                          authorId: user?.uid || null,
                          authorName: user?.displayName || user?.email || 'User',
                          createdAt: serverTimestamp(),
                          expiresAt,
                        });
                        setChatText('');
                      } finally { /* ignore */ }
                    }}
                    className="inline-flex items-center justify-center gap-1 rounded-md bg-emerald-600 text-white px-3 py-2 text-[12px] disabled:opacity-60"
                  >
                    <Send className="h-3.5 w-3.5" /> Send
                  </button>
                </div>
              </Card>
            </>
          )}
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
            <div className="mt-2 rounded border border-slate-200 bg-slate-50 px-3 py-2 text-[11px] text-slate-600">
              Notifications: <span className="font-medium capitalize">{notificationPermission}</span>
              {fcmToken ? ' • device linked' : ' • no device token'}
            </div>
            <div className="flex gap-2 mt-3">
              {notificationPermission !== 'granted' && (
                <button
                  onClick={enablePushNotifications}
                  disabled={notificationBusy}
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded bg-emerald-600 text-white text-xs disabled:opacity-60"
                >
                  <Bell className="h-3.5 w-3.5" /> Enable Notifications
                </button>
              )}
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
