import * as functions from 'firebase-functions/v1';
import crypto from 'node:crypto';
import { initializeApp, getApps } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { getMessaging } from 'firebase-admin/messaging';
import { getAuth } from 'firebase-admin/auth';

if (!getApps().length) {
  initializeApp();
}
const db = getFirestore();
const adminAuth = getAuth();
const IS_EMULATOR = process.env.FUNCTIONS_EMULATOR === 'true' || !!process.env.FIREBASE_AUTH_EMULATOR_HOST;
const CRON_SECRET = process.env.CRON_SECRET || (IS_EMULATOR ? 'dev-secret' : undefined);
const CORS_ORIGINS = (process.env.CORS_ALLOWED_ORIGINS || '*')
  .split(',')
  .map((o) => o.trim())
  .filter(Boolean);
// Feature toggle: enable time-based automation and planning.
const ENABLE_AUTOMATION = true;

// Minimal CORS for HTTP functions (allows localhost access while gated by auth headers)
function applyCors(req: functions.https.Request, res: functions.Response<any>) {
  const origin = req.get('origin') || '*';
  const allowAll = CORS_ORIGINS.includes('*');
  const allowOrigin = allowAll || (origin !== '*' && CORS_ORIGINS.includes(origin));
  if (allowAll) {
    res.set('Access-Control-Allow-Origin', '*');
  } else if (allowOrigin) {
    res.set('Access-Control-Allow-Origin', origin);
    res.set('Vary', 'Origin');
  }
  res.set('Access-Control-Allow-Headers', 'Authorization, Content-Type, x-cron-secret, x-plan-token');
  res.set('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  if (allowOrigin && origin !== '*') {
    res.set('Access-Control-Allow-Credentials', 'true');
  }
}

function withCors(handler: (req: functions.https.Request, res: functions.Response<any>) => Promise<any> | any) {
  return async (req: functions.https.Request, res: functions.Response<any>) => {
    applyCors(req, res);
    if (req.method === 'OPTIONS') { res.status(204).send(''); return; }
    return handler(req, res);
  };
}

// Configurable owner email (set via: firebase functions:config:set app.owner_email="nimnada@ideahub.lk")
const ownerEmailCfg = (functions.config().app?.owner_email as string | undefined)?.toLowerCase();
const OWNER_EMAIL = ownerEmailCfg || 'nimnada@ideahub.lk';

// Require manager/admin role strictly (no emulator bypass)
function assertManagerOrAdmin(context: functions.https.CallableContext) {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated','login required');
  const role = (context.auth.token as any).role;
  const email = ((context.auth.token as any).email || '').toLowerCase();
  if (role === 'manager' || role === 'admin') return;
  if (email === OWNER_EMAIL) return; // owner acts as admin
  throw new functions.https.HttpsError('permission-denied','role required');
}

// Small helper to append an audit log
async function audit(entry: Record<string, any>) {
  try {
    await db.collection('audit_logs').add({
      ...entry,
      at: FieldValue.serverTimestamp(),
    });
  } catch {/* ignore audit failures */}
}

type PollDocPick = {
  id: string;
  ref: FirebaseFirestore.DocumentReference;
  data: any;
};

async function listPollsForDate(date: string): Promise<PollDocPick[]> {
  const snap = await db.collection('polls').where('date', '==', date).get();
  return snap.docs.map((docSnap) => ({ id: docSnap.id, ref: docSnap.ref, data: docSnap.data() }));
}

function sortPollsPrimaryFirst(polls: PollDocPick[]): PollDocPick[] {
  return [...polls].sort((a, b) => {
    const aQuick = !!a.data?.quick;
    const bQuick = !!b.data?.quick;
    if (aQuick !== bQuick) return aQuick ? 1 : -1;
    const aOpenAt = Number(a.data?.openAt || 0);
    const bOpenAt = Number(b.data?.openAt || 0);
    if (aOpenAt !== bOpenAt) return bOpenAt - aOpenAt;
    return b.id.localeCompare(a.id);
  });
}

function pickPrimaryPoll(polls: PollDocPick[]): PollDocPick | null {
  const filtered = polls.filter((p) => p.data?.state !== 'terminated');
  return sortPollsPrimaryFirst(filtered)[0] || null;
}

function pickPollByStates(polls: PollDocPick[], states: string[]): PollDocPick | null {
  const allowed = new Set(states);
  const filtered = polls.filter((p) => p.data?.state !== 'terminated' && allowed.has(String(p.data?.state || '')));
  return sortPollsPrimaryFirst(filtered)[0] || null;
}

type NotifyAudience = 'all' | 'voters' | 'non_voters' | 'manager_admin';

type NotifyEventInput = {
  eventType: string;
  title: string;
  body: string;
  audience: NotifyAudience;
  pollId?: string;
  pollDate?: string;
  by?: string;
  dedupeKey?: string;
  data?: Record<string, string>;
};

type TargetUser = {
  uid: string;
  role: string;
  email: string;
  tokens: string[];
};

function isIdeahubEmail(email?: string | null) {
  const e = (email || '').toLowerCase();
  return e.endsWith('@ideahub.lk') || e === OWNER_EMAIL;
}

async function loadTargetUsers(audience: NotifyAudience, pollId?: string): Promise<TargetUser[]> {
  const usersSnap = await db.collection('users').get();
  const users: TargetUser[] = [];
  usersSnap.forEach((docSnap) => {
    const d: any = docSnap.data() || {};
    const email = String(d.email || '').toLowerCase();
    if (!isIdeahubEmail(email)) return;
    users.push({
      uid: docSnap.id,
      role: String(d.role || 'user'),
      email,
      tokens: Array.isArray(d.fcmTokens) ? d.fcmTokens.filter((t: any) => typeof t === 'string' && t.trim()) : [],
    });
  });

  if (audience === 'all') return users;
  if (audience === 'manager_admin') {
    return users.filter((u) => u.role === 'manager' || u.role === 'admin' || u.email === OWNER_EMAIL);
  }
  if (!pollId) return [];

  const votesSnap = await db.collection(`polls/${pollId}/votes`).get();
  const voted = new Set<string>();
  votesSnap.forEach((v) => voted.add(v.id));
  if (audience === 'voters') return users.filter((u) => voted.has(u.uid));
  return users.filter((u) => !voted.has(u.uid));
}

function chunk<T>(arr: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < arr.length; i += size) out.push(arr.slice(i, i + size));
  return out;
}

async function writeInboxNotifications(users: TargetUser[], input: NotifyEventInput) {
  if (!users.length) return;
  const createdAtMs = Date.now();
  const route = '/';
  const batches = chunk(users, 350);
  for (const group of batches) {
    const batch = db.batch();
    for (const user of group) {
      const ref = db.collection(`users/${user.uid}/notifications`).doc();
      batch.set(ref, {
        userId: user.uid,
        eventType: input.eventType,
        title: input.title,
        body: input.body,
        pollId: input.pollId || null,
        pollDate: input.pollDate || null,
        route,
        isRead: false,
        createdAtMs,
        createdAt: FieldValue.serverTimestamp(),
      });
    }
    await batch.commit();
  }
}

async function sendPushNotifications(users: TargetUser[], input: NotifyEventInput) {
  const tokenOwner = new Map<string, string>();
  const tokens: string[] = [];
  for (const user of users) {
    for (const token of user.tokens) {
      if (!tokenOwner.has(token)) {
        tokenOwner.set(token, user.uid);
        tokens.push(token);
      }
    }
  }
  if (!tokens.length) return { success: 0, failure: 0 };

  let success = 0;
  let failure = 0;
  const invalidByUser = new Map<string, string[]>();
  const payloadData: Record<string, string> = {
    eventType: input.eventType,
    pollId: input.pollId || '',
    ...input.data,
  };

  for (const tokenChunk of chunk(tokens, 500)) {
    try {
      const result = await getMessaging().sendEachForMulticast({
        tokens: tokenChunk,
        notification: { title: input.title, body: input.body },
        webpush: {
          fcmOptions: { link: '/' },
          notification: {
            title: input.title,
            body: input.body,
            icon: '/icons/icon-192.png',
            badge: '/icons/icon-192.png',
            data: { pollId: input.pollId || '', eventType: input.eventType },
          },
        },
        data: payloadData,
      });
      success += result.successCount;
      failure += result.failureCount;
      result.responses.forEach((r, idx) => {
        if (r.success) return;
        const code = (r.error as any)?.code || '';
        if (!code.includes('registration-token-not-registered') && !code.includes('invalid-argument')) return;
        const token = tokenChunk[idx];
        const uid = tokenOwner.get(token);
        if (!uid) return;
        const list = invalidByUser.get(uid) || [];
        list.push(token);
        invalidByUser.set(uid, list);
      });
    } catch {
      failure += tokenChunk.length;
    }
  }

  const cleanup: Promise<any>[] = [];
  invalidByUser.forEach((tokensForUser, uid) => {
    const unique = Array.from(new Set(tokensForUser));
    const updates = unique.map((token) => db.doc(`users/${uid}`).update({ fcmTokens: FieldValue.arrayRemove(token) }));
    cleanup.push(Promise.all(updates));
  });
  await Promise.all(cleanup);
  return { success, failure };
}

async function wasAlreadyDispatched(dedupeKey: string): Promise<boolean> {
  const hash = crypto.createHash('sha1').update(dedupeKey).digest('hex');
  const ref = db.doc(`ops/notification_dispatch/${hash}`);
  return db.runTransaction(async (tx) => {
    const snap = await tx.get(ref);
    if (snap.exists) return true;
    tx.set(ref, { dedupeKey, createdAt: FieldValue.serverTimestamp() }, { merge: true });
    return false;
  });
}

async function emitNotification(input: NotifyEventInput) {
  const dedupe = input.dedupeKey || `${input.eventType}:${input.pollId || input.pollDate || 'global'}`;
  if (await wasAlreadyDispatched(dedupe)) {
    return { skipped: true, reason: 'duplicate' };
  }
  const users = await loadTargetUsers(input.audience, input.pollId);
  await writeInboxNotifications(users, input);
  const push = await sendPushNotifications(users, input);
  await audit({
    type: 'notification_dispatch',
    eventType: input.eventType,
    audience: input.audience,
    pollId: input.pollId || null,
    pollDate: input.pollDate || null,
    recipients: users.length,
    pushSuccess: push.success,
    pushFailure: push.failure,
    by: input.by || 'system',
  });
  return { skipped: false, recipients: users.length, ...push };
}

function currentColomboDateAndTime() {
  const now = new Date();
  const tz = 'Asia/Colombo';
  const date = now.toLocaleDateString('en-CA', { timeZone: tz });
  const hh = now.toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false });
  return { now, date, hhmm: hh };
}

function toValidTime(value: any): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  return /^([01]\d|2[0-3]):([0-5]\d)$/.test(t) ? t : null;
}

async function processScheduledReminders() {
  const { date, hhmm } = currentColomboDateAndTime();
  const settingsSnap = await db.doc('settings/global').get();
  if (!settingsSnap.exists) return;
  const settings: any = settingsSnap.data() || {};
  const poll = pickPrimaryPoll(await listPollsForDate(date));
  if (!poll || poll.data?.state === 'terminated' || poll.data?.state === 'delivered') return;

  const flagsRef = db.doc(`ops/notification_flags/${date}`);
  const flagsSnap = await flagsRef.get();
  const sentMap: Record<string, boolean> = (flagsSnap.exists ? ((flagsSnap.data() as any).sentMap || {}) : {}) as Record<string, boolean>;

  const voteTimes = Array.isArray(settings.pollReminderTimes) ? settings.pollReminderTimes.map(toValidTime).filter(Boolean) as string[] : [];
  const managerFirst = toValidTime(settings.managerFirstReminderTime);
  const managerFinal = toValidTime(settings.managerFinalReminderTime);
  const pendingWrites: Record<string, any> = {};

  if (voteTimes.includes(hhmm)) {
    const key = `vote:${hhmm}`;
    if (!sentMap[key] && (poll.data?.state === 'open' || poll.data?.state === 'closing_soon')) {
      await emitNotification({
        eventType: 'vote_reminder',
        title: 'Lunch Vote Reminder',
        body: 'Please submit your lunch vote.',
        audience: 'non_voters',
        pollId: poll.id,
        pollDate: date,
        dedupeKey: `vote_reminder:${date}:${hhmm}:${poll.id}`,
      });
      pendingWrites[`sentMap.${key}`] = true;
      pendingWrites[`sentAt.${key}`] = FieldValue.serverTimestamp();
    }
  }

  const needsOrder = !['ordered', 'en_route', 'delivered', 'terminated'].includes(String(poll.data?.state || ''));
  if (needsOrder && managerFirst === hhmm) {
    const key = `manager_first:${hhmm}`;
    if (!sentMap[key]) {
      await emitNotification({
        eventType: 'manager_reminder',
        title: 'Manager Reminder',
        body: 'Please place the lunch order.',
        audience: 'manager_admin',
        pollId: poll.id,
        pollDate: date,
        dedupeKey: `manager_reminder:${date}:${hhmm}:${poll.id}`,
      });
      pendingWrites[`sentMap.${key}`] = true;
      pendingWrites[`sentAt.${key}`] = FieldValue.serverTimestamp();
    }
  }

  if (needsOrder && managerFinal === hhmm) {
    const key = `manager_final:${hhmm}`;
    if (!sentMap[key]) {
      await emitNotification({
        eventType: 'manager_final_reminder',
        title: 'Final Manager Reminder',
        body: 'Order is still pending. Please update status now.',
        audience: 'manager_admin',
        pollId: poll.id,
        pollDate: date,
        dedupeKey: `manager_final_reminder:${date}:${hhmm}:${poll.id}`,
      });
      pendingWrites[`sentMap.${key}`] = true;
      pendingWrites[`sentAt.${key}`] = FieldValue.serverTimestamp();
    }
  }

  if (Object.keys(pendingWrites).length) {
    await flagsRef.set({
      date,
      updatedAt: FieldValue.serverTimestamp(),
      ...pendingWrites,
    }, { merge: true });
  }
}

// Helper to set custom claims on first sign-in (simplified; production would secure via allowlist)
export const authOnCreate = functions.region('us-central1').auth.user().onCreate(async (user: functions.auth.UserRecord) => {
  const email = user.email || '';
  const normalizedEmail = email.toLowerCase();
  const isOwner = normalizedEmail === OWNER_EMAIL;
  if (!email.endsWith('@ideahub.lk') && !isOwner) {
    // disable account if outside domain
    await adminAuth.updateUser(user.uid, { disabled: true });
    return;
  }
  // Promote designated owner automatically
  const baseRole = isOwner ? 'admin' : 'user';
  await adminAuth.setCustomUserClaims(user.uid, { role: baseRole });
  await db.doc(`users/${user.uid}`).set({
    email,
    displayName: user.displayName || '',
    photoURL: user.photoURL || '',
    role: baseRole,
    createdAt: FieldValue.serverTimestamp(),
  }, { merge: true });
});

// Placeholder HTTP function for open poll scheduling (to be expanded)
export const openPollForToday = functions.region('us-central1').https.onRequest(withCors(async (req: functions.https.Request, res: functions.Response<any>) => {
  if (!ENABLE_AUTOMATION) { res.status(410).json({ error: 'automation_disabled' }); return; }
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) {
    res.status(401).send('unauthorized');
    return;
  }
  const tz = 'Asia/Colombo';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz }); // YYYY-MM-DD
  const pollsCol = db.collection('polls');
  const todaysPolls = await listPollsForDate(dateStr);
  const existing = pickPrimaryPoll(todaysPolls);
  if (existing) { res.json({ status:'exists', id: existing.id }); return; }
  const settingsSnap = await db.doc('settings/global').get();
  if (!settingsSnap.exists) { res.status(500).json({ error: 'missing settings/global'}); return; }
  const settings = settingsSnap.data() as any;
  const days: string[] = settings.pollDaysOfWeek || [];
  const weekday = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' 00:00:00 GMT+0530').getDay().toString();
  if (days.length && !days.includes(weekday)) { res.json({ status:'skipped_day'}); return; }
  // compute openAt / closeAt using configured open & close times (defaults)
  const openTime = settings.pollOpenTime || '08:30';
  const closeTime = settings.pollCloseTime || '11:30';
  const openDate = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' ' + openTime + ':00 GMT+0530');
  const closeDate = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' ' + closeTime + ':00 GMT+0530');
  const openAt = openDate.getTime();
  const docRef = await pollsCol.add({
    date: dateStr,
    state: 'open',
    openAt,
    closeAt: closeDate.getTime(),
    shopId: settings.defaultShopId || null,
    adequacyPeoplePerPacket: settings.adequacyPeoplePerPacket || 1.45,
    counts: { brought:0, shared:0, single:0 },
    calc: {}
  });
  await audit({ type: 'poll_opened', pollId: docRef.id });
  res.json({ status:'created', id: docRef.id });
}));

// Callable: force-open today's poll (manager/admin)
export const forceOpenTodayPoll = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const tz = 'Asia/Colombo';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  
  // VALIDATION: Only allow opening TODAY's poll
  // Managers can force-open ONLY if we're still on the same calendar day (Asia/Colombo timezone)
  // This prevents creating polls for future dates or past dates
  const requestedDate = (data as any)?.date;
  if (requestedDate && requestedDate !== dateStr) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Cannot force-open poll for ${requestedDate}. You can only force-open today's poll (${dateStr}).`
    );
  }
  
  // Additional safety: Ensure we're creating poll for TODAY, not past/future
  // This prevents clock skew or manipulation issues
  if (dateStr !== now.toLocaleDateString('en-CA', { timeZone: tz })) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Clock synchronization error. Cannot create poll.'
    );
  }
  
  const pollsCol = db.collection('polls');
  // Check existing polls for today
  const todays = await pollsCol.where('date','==', dateStr).get();
  
  // VALIDATION 1: Prevent if an active poll already exists (open or closing_soon)
  const active = todays.docs.find(d => {
    const s = (d.data() as any).state;
    return s === 'open' || s === 'closing_soon';
  });
  if (active) {
    return { status:'exists', id: active.id, message: 'An active poll already exists for today.' };
  }
  
  // VALIDATION 2: Prevent if today already has a FINALIZED poll (delivered + finalizedAt)
  // This means the day is DONE - no more polls should be created
  const finalized = todays.docs.find(d => {
    const data = d.data() as any;
    return data.state === 'delivered' && data.finalizedAt;
  });
  if (finalized) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Cannot start today's poll. Today's poll is already finalized. Please wait until tomorrow to open a new poll.`
    );
  }
  const settingsSnap = await db.doc('settings/global').get();
  // Be tolerant: if settings missing, use reasonable defaults so managers can still operate.
  const settings:any = settingsSnap.exists ? settingsSnap.data() : {};
  const openTime = settings.pollOpenTime || '08:30';
  const closeTime = settings.pollCloseTime || '11:30';
  const openDate = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' ' + openTime + ':00 GMT+0530');
  const closeDate = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' ' + closeTime + ':00 GMT+0530');
  const ref = await pollsCol.add({
    date: dateStr,
    state: 'open',
    // Always set openAt/closeAt to the configured times for TODAY (not "now").
    openAt: openDate.getTime(),
    closeAt: closeDate.getTime(),
    shopId: settings.defaultShopId || null,
    adequacyPeoplePerPacket: settings.adequacyPeoplePerPacket || 1.45,
    counts: { brought:0, shared:0, single:0 },
    calc: {}
  });
  await audit({ type: 'poll_opened', pollId: ref.id, by: context.auth?.uid || 'unknown' });
  return { status:'created', id: ref.id };
});

// Callable: start a quick ad-hoc poll for N minutes (default 30) (manager/admin)
export const startQuickPoll = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const tz = 'Asia/Colombo';
  const now = new Date();
  const nowTs = now.getTime();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  const minutes = Math.max(5, Math.min(240, Number((data as any)?.minutes) || 30));
  const pollsCol = db.collection('polls');
  const settingsSnap = await db.doc('settings/global').get();
  if (!settingsSnap.exists) throw new functions.https.HttpsError('failed-precondition','missing settings/global');
  const settings:any = settingsSnap.data();
  const ref = await pollsCol.add({
    date: dateStr,
    state: 'open',
    openAt: nowTs,
    closeAt: nowTs + minutes*60*1000,
    shopId: settings.defaultShopId || null,
    adequacyPeoplePerPacket: settings.adequacyPeoplePerPacket || 1.45,
    counts: { brought:0, shared:0, single:0 },
    calc: {},
    quick: true
  });
  await audit({ type: 'poll_opened_quick', pollId: ref.id, minutes, by: context.auth?.uid || 'unknown' });
  return { status:'created', id: ref.id };
});

// Scheduled automation: open/closing-soon/close based on settings (every minute, Asia/Colombo)
async function runSchedulerTick() {
  if (!ENABLE_AUTOMATION) return;
  // If Next Actions scheduler is configured, skip this legacy tick to avoid double actions.
  try {
    const na = await db.doc('ops/next_actions').get();
    if (na.exists) return;
  } catch {/* ignore */}
  const tz = 'Asia/Colombo';
  const now = new Date();
  const nowTs = now.getTime();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  const settingsSnap = await db.doc('settings/global').get();
  if (!settingsSnap.exists) { return; }
  const settings:any = settingsSnap.data();
  const days: string[] = settings.pollDaysOfWeek || [];
  const weekday = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' 00:00:00 GMT+0530').getDay().toString();
  if (days.length && !days.includes(weekday)) { return; }
  const openTime = settings.pollOpenTime || '08:30';
  const closeTime = settings.pollCloseTime || '11:30';
  const autoEnrouteTime: string = settings.autoEnrouteTime || '12:30';
  const autoDeliveredTime: string = settings.autoDeliveredTime || '13:00';
  const baseStr = now.toLocaleDateString('en-US', { timeZone: tz });
  const openAt = new Date(baseStr + ' ' + openTime + ':00 GMT+0530').getTime();
  const closeAt = new Date(baseStr + ' ' + closeTime + ':00 GMT+0530').getTime();
  const closingSoonAt = closeAt - 5*60*1000; // 5 minutes before close
  const enRouteAt = new Date(baseStr + ' ' + autoEnrouteTime + ':00 GMT+0530').getTime();
  const deliveredAt = new Date(baseStr + ' ' + autoDeliveredTime + ':00 GMT+0530').getTime();

  const pollsCol = db.collection('polls');
  const todaysPolls = await listPollsForDate(dateStr);
  const selected = pickPrimaryPoll(todaysPolls);
  const hasPoll = !!selected;
  const pollRef = hasPoll ? selected!.ref : null;
  const poll = hasPoll ? selected!.data as any : null;

  // Auto-open if time reached and no poll exists
  if (!hasPoll && nowTs >= openAt && nowTs < closeAt) {
    const ref = await pollsCol.add({
      date: dateStr,
      state: 'open',
      openAt,
      closeAt,
      shopId: settings.defaultShopId || null,
      adequacyPeoplePerPacket: settings.adequacyPeoplePerPacket || 1.45,
      counts: { brought:0, shared:0, single:0 },
      calc: {}
    });
    await audit({ type: 'poll_opened_auto', pollId: ref.id });
    return;
  }

  if (!hasPoll) return;

  // Respect manual overrides: don't reopen or change post-order states beyond the intended flow
  const state: string = poll.state;
  const pollCloseAt = Number(poll.closeAt || 0) || closeAt;
  const pollClosingSoonAt = pollCloseAt - 5 * 60 * 1000;
  const effectiveEnRouteAt = Math.max(enRouteAt, pollCloseAt);
  const effectiveDeliveredAt = Math.max(deliveredAt, effectiveEnRouteAt);

  // Mark closing soon
  if ((state === 'open') && nowTs >= pollClosingSoonAt && nowTs < pollCloseAt) {
    await pollRef!.update({ state: 'closing_soon' });
    await audit({ type: 'poll_mark_closing_soon', pollId: pollRef!.id });
    return;
  }

  // Auto-close at close time if still open/closing_soon
  // BUT: if poll was recently extended, skip auto-close (give extension time to propagate)
  if ((state === 'open' || state === 'closing_soon') && nowTs >= pollCloseAt) {
    const extendedAt = Number(poll.extendedAt || 0);
    const timeSinceExtension = nowTs - extendedAt;
    // If extended within last 10 seconds, skip this closure attempt (extension still propagating)
    if (timeSinceExtension > 10000 || extendedAt === 0) {
      await pollRef!.update({ state: 'closed' });
      await audit({ type: 'poll_closed_auto', pollId: pollRef!.id });
      return;
    }
  }

  // Auto-mark En Route ONLY if manager set Ordered and time reached
  if (state === 'ordered' && nowTs >= effectiveEnRouteAt && nowTs < effectiveDeliveredAt) {
    await pollRef!.update({ state: 'en_route', enRouteAt: nowTs });
    await audit({ type: 'poll_en_route_auto', pollId: pollRef!.id });
    return;
  }

  // Auto-mark Delivered ONLY if already En Route and time reached
  if (state === 'en_route' && nowTs >= effectiveDeliveredAt) {
    await pollRef!.update({ state: 'delivered', deliveredAt: nowTs });
    await audit({ type: 'poll_delivered_auto', pollId: pollRef!.id });
    return;
  }

  await processScheduledReminders();
}

export const schedulerTick = functions
  .region('us-central1')
  .pubsub.schedule('* * * * *')
  .timeZone('Asia/Colombo')
  .onRun(async () => { await runSchedulerTick(); return null; });

// Dev/ops HTTP endpoint to run the same scheduler logic (requires secret header)
export const schedulerTickHttp = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  if (!ENABLE_AUTOMATION) { res.status(410).json({ error: 'automation_disabled' }); return; }
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  await runSchedulerTick();
  res.json({ status: 'ok' });
}));

// Helper: recompute calc using same logic as frontend
function calcFromCounts(B:number,S:number,I:number,R:number) {
  const P_shared = Math.ceil(S / 2);
  const P_single = I;
  const people = S + B;
  const packets = B + P_shared;
  const actualR = people / Math.max(1, packets);
  const P_shared_reco = Math.max(0, Math.ceil(people / R) - B);
  const delta = P_shared_reco - P_shared;
  let adequacy: 'too_low'|'good'|'too_high' = 'good';
  if (actualR > 1.6) adequacy = 'too_low';
  else if (actualR < 1.3) adequacy = 'too_high';
  const suggestion = delta>0 ? `Order +${delta} more shared packet(s)` : (delta<0 ? `Reduce ${Math.abs(delta)} shared packet(s)` : 'Looks good');
  return { P_shared, P_single, totalPacketsToOrder: P_shared + P_single, adequacy, suggestion, actualR: +actualR.toFixed(2), delta };
}

// Trigger: on vote write update counts & calc snapshot
export const onVoteWrite = functions.region('us-central1').firestore.document('polls/{pollId}/votes/{uid}').onWrite(async (change, context) => {
  const pollId = context.params.pollId;
  const pollRef = db.doc(`polls/${pollId}`);
  const before = change.before.exists ? change.before.data() as any : null;
  const after = change.after.exists ? change.after.data() as any : null;
  const diff: Record<string, number> = { brought:0, shared:0, single:0 };
  const applyChoice = (choice: string | undefined, delta: number, qty?: number|null) => {
    if (!choice) return;
    if (choice === 'brought') diff.brought += delta;
    else if (choice === 'shared') diff.shared += delta;
    else if (choice === 'single') diff.single += (qty && qty>0 ? delta*qty : delta);
  };
  if (before && !after) { // deletion
    applyChoice(before.choice, -1, Math.max(1, Number(before.quantity)||1));
  } else if (!before && after) { // creation
    applyChoice(after.choice, +1, Math.max(1, Number(after.quantity)||1));
  } else if (before && after) { // update
    if (before.choice !== after.choice) {
      applyChoice(before.choice, -1, Math.max(1, Number(before.quantity)||1));
      applyChoice(after.choice, +1, Math.max(1, Number(after.quantity)||1));
    } else if (after.choice === 'single') {
      // Same choice 'single' but quantity changed
      const prev = Math.max(1, Number(before.quantity)||1);
      const next = Math.max(1, Number(after.quantity)||1);
      const deltaQty = next - prev;
      if (deltaQty !== 0) diff.single += deltaQty;
    }
  }
  if (!diff.brought && !diff.shared && !diff.single) return;
  await db.runTransaction(async tx => {
    const pollSnap = await tx.get(pollRef);
    if (!pollSnap.exists) return;
    const poll = pollSnap.data() as any;
    const counts = poll.counts || { brought:0, shared:0, single:0 };
    const newCounts = {
      brought: Math.max(0, (counts.brought || 0) + diff.brought),
      shared: Math.max(0, (counts.shared || 0) + diff.shared),
      single: Math.max(0, (counts.single || 0) + diff.single)
    };
    const calc = calcFromCounts(newCounts.brought, newCounts.shared, newCounts.single, poll.adequacyPeoplePerPacket || 1.45);
    // PRESERVE locked packets and manual adjustments made by manager
    const lockedPackets = Number(poll.lockedPackets || 0);
    const appliedSharedPackets = Number(poll?.calc?.appliedSharedPackets || 0);
    tx.update(pollRef, { counts: newCounts, calc: { ...calc, appliedSharedPackets }, lockedPackets });
  });
});

export const closePoll = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const todayPolls = await listPollsForDate(today);
  const target = pickPollByStates(todayPolls, ['open', 'closing_soon']);
  if (!target) { res.json({ status:'no_poll'}); return; }
  const ref = target.ref;
  await ref.update({ state: 'closed' });
  await audit({ type: 'poll_closed', pollId: target.id });
  res.json({ status:'closed', id: target.id });
}));

// Scheduled (HTTP+Scheduler) function to mark poll as closing soon ~15 min before closeAt and send reminder
export const markClosingSoon = functions.region('us-central1').https.onRequest(withCors( async (req, res) => {
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const todayPolls = await listPollsForDate(today);
  const snap = pickPollByStates(todayPolls, ['open']);
  if (!snap) { res.json({ status:'no_poll'}); return; }
  const poll: any = snap.data;
  if (poll.state !== 'open') { res.json({ status:'not_open' }); return; }
  const now = Date.now();
  if (poll.closeAt && poll.closeAt - now < 5 * 60 * 1000) { // within 5 mins => mark closing_soon
    await snap.ref.update({ state: 'closing_soon' });
    await audit({ type: 'poll_state', state: 'closing_soon', pollId: snap.id });
    // Send a topic notification (all tokens subscribed client side manually later or via admin panel)
    try {
      await getMessaging().send({ topic: 'lunch', notification: { title: 'Lunch Poll Closing Soon', body: 'Submit or adjust your vote now.' }, data: { type: 'closing_soon', pollId: snap.id } });
    } catch (e) { /* ignore */ }
    res.json({ status:'updated' });
  } else {
    res.json({ status:'too_early' });
  }
}));

// HTTP: mark En Route if today poll is in 'ordered' state (for Cloud Scheduler at autoEnrouteTime)
export const markEnRouteIfOrdered = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const todayPolls = await listPollsForDate(today);
  const snap = pickPollByStates(todayPolls, ['ordered']);
  if (!snap) { res.json({ status:'no_poll'}); return; }
  const poll: any = snap.data;
  if (poll.state !== 'ordered') { res.json({ status:'skipped', reason: 'state_not_ordered' }); return; }
  await snap.ref.update({ state: 'en_route', enRouteAt: Date.now() });
  await audit({ type: 'poll_en_route_http', pollId: snap.id });
  res.json({ status: 'updated', id: snap.id });
}));

// HTTP: mark Delivered if today poll is in 'en_route' state (for Cloud Scheduler at autoDeliveredTime)
export const markDeliveredIfEnRoute = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const todayPolls = await listPollsForDate(today);
  const snap = pickPollByStates(todayPolls, ['en_route']);
  if (!snap) { res.json({ status:'no_poll'}); return; }
  const poll: any = snap.data;
  if (poll.state !== 'en_route') { res.json({ status:'skipped', reason: 'state_not_en_route' }); return; }
  await snap.ref.update({ state: 'delivered', deliveredAt: Date.now() });
  await audit({ type: 'poll_delivered_http', pollId: snap.id });
  res.json({ status: 'updated', id: snap.id });
}));

// Callable: extend poll close time by N minutes (manager/admin)
export const extendPollClose = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const { pollId, minutes } = data as { pollId:string; minutes?: number };
  if (!pollId) throw new functions.https.HttpsError('invalid-argument','pollId required');
  const mins = Math.max(1, Math.min(180, Number(minutes)||30));
  const ref = db.doc(`polls/${pollId}`);
  const snap = await ref.get();
  if (!snap.exists) throw new functions.https.HttpsError('not-found','poll not found');
  const now = Date.now();
  const cur = (snap.data() as any).closeAt || now;
  const newClose = cur > now ? (cur + mins*60*1000) : (now + mins*60*1000);
  await ref.update({ 
    closeAt: newClose, 
    state: 'open',
    extendedAt: now  // Flag so scheduler knows not to auto-close too soon
  });
  await audit({ type: 'poll_extended', pollId, minutes: mins, by: context.auth?.uid || 'unknown' });
  const pollAfter = await ref.get();
  const pollData: any = pollAfter.exists ? pollAfter.data() : {};
  await emitNotification({
    eventType: 'poll_extended',
    title: 'Poll Extended',
    body: `Lunch poll was extended by ${mins} minute(s).`,
    audience: 'all',
    pollId,
    pollDate: String(pollData?.date || ''),
    by: context.auth?.uid || 'unknown',
    dedupeKey: `poll_extended:${pollId}:${newClose}`,
  });
  return { status:'ok', closeAt: newClose };
});

// Callable: finalize day funds summary (manager/admin only)
export const finalizeDay = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const pollId: string = data.pollId;
  if (!pollId) throw new functions.https.HttpsError('invalid-argument','pollId required');
  const pollRef = db.doc(`polls/${pollId}`);
  const pollSnap = await pollRef.get();
  if (!pollSnap.exists) throw new functions.https.HttpsError('not-found','poll not found');
  const poll: any = pollSnap.data();
  if (!poll?.paymentsFinalized) {
    throw new functions.https.HttpsError('failed-precondition','payments_not_finalized');
  }
  // Ensure payments are still valid (no changes after paymentsFinalizedAt)
  const paymentsFinalizedAt = Number(poll.paymentsFinalizedAt)||0;
  if (!paymentsFinalizedAt) {
    throw new functions.https.HttpsError('failed-precondition','payments_outdated', { reason:'missing_paymentsFinalizedAt' });
  }
  // Gather latest change timestamps: votes, payments, withdrawals (shortage cover), order updates
  let latestVoteTs = 0; let latestPaymentTs = 0; let latestWithdrawalTs = 0;
  const votesSnapForFreshness = await db.collection(`polls/${pollId}/votes`).get();
  votesSnapForFreshness.forEach(v => { const d:any = v.data(); latestVoteTs = Math.max(latestVoteTs, Number(d.updatedAt)||0, Number(d.createdAt)||0); });
  const paymentsSnapForFreshness = await db.collection(`polls/${pollId}/payments`).get();
  paymentsSnapForFreshness.forEach(p => { const d:any = p.data(); latestPaymentTs = Math.max(latestPaymentTs, Number(d.ts)||0); });
  const withdrawalsSnap = await db.collection('fund_ledger').where('date','==', poll.date).where('type','==','withdrawal').where('pollId','==', pollId).get();
  withdrawalsSnap.forEach(w => { const d:any = w.data(); const c = d.createdAt; const ms = c?.toMillis ? c.toMillis() : (Number(c)||0); if (ms) latestWithdrawalTs = Math.max(latestWithdrawalTs, ms); });
  const orderUpdatedAt = Number(poll.orderUpdatedAt)||0; const orderedAt = Number(poll.orderedAt)||0;
  const lastChangeTs = Math.max(latestVoteTs, latestPaymentTs, latestWithdrawalTs, orderUpdatedAt, orderedAt);
  if (lastChangeTs > paymentsFinalizedAt) {
    throw new functions.https.HttpsError('failed-precondition','payments_outdated', { lastChangeTs, paymentsFinalizedAt });
  }
  const date = poll.date;
  // Support multiple polls per day (e.g., quick polls). Canonical doc remains funds/{date} for first poll that finalizes.
  // Additional polls store at funds/{date}-{pollId}. If canonical already exists and it's for a different poll, we still create a per-poll doc.
  const canonicalRef = db.doc(`funds/${date}`);
  const canonicalSnap = await canonicalRef.get();
  const perPollRef = db.doc(`funds/${date}-${pollId}`);
  let writingRef = canonicalRef;
  if (canonicalSnap.exists) {
    const existingData:any = canonicalSnap.data();
    if (existingData && existingData.pollId && existingData.pollId !== pollId) {
      writingRef = perPollRef; // existing canonical belongs to another poll (likely first poll), create per-poll summary
    } else if (poll.quick && existingData && !existingData.quick && existingData.pollId !== pollId) {
      writingRef = perPollRef; // quick poll after normal poll
    } else if (existingData && !existingData.pollId && pollId !== (existingData as any).pollId) {
      // Legacy canonical without pollId – if current poll differs we create per-poll doc
      if (pollId !== 'unknown') writingRef = perPollRef;
    } else if (canonicalSnap.exists && (existingData?.pollId === pollId)) {
      return existingData; // same poll already finalized
    }
  }
  // If canonical does not exist but this is a quick poll AND another poll might finalize later, still use canonical first to keep primary summary simple.
  const shopId = poll.shopId;
  const shopSnap = await db.doc(`shops/${shopId}`).get();
  const shop: any = shopSnap.exists ? shopSnap.data() : { menu:{}, sharedDiscountPerPerson:{} };
  // Re-use a fresh votes snapshot for calculation (if earlier snapshot used for freshness, reuse that)
  const votesSnap = votesSnapForFreshness;
  interface CatStats { people:number; packets:number; collected:number; cost:number; }
  const shared: Record<string,CatStats> = {}; const single: Record<string,CatStats> = {};
  const menuKeys = Object.keys(shop.menu || {});
  const defCat = (poll.defaultCategory && menuKeys.includes(poll.defaultCategory)) ? poll.defaultCategory : (shop.defaultCategory && menuKeys.includes(shop.defaultCategory) ? shop.defaultCategory : (menuKeys[0] || ''));
  const appliedSharedPackets = Math.max(0, Number(poll?.calc?.appliedSharedPackets) || 0);
  votesSnap.forEach((v:any) => {
    const d:any = v.data();
    if (d.choice === 'shared') {
      const c = (d.category && menuKeys.includes(d.category)) ? d.category : defCat;
      if (!shared[c]) shared[c] = { people:0, packets:0, collected:0, cost:0 };
      shared[c].people++;
    } else if (d.choice === 'single') {
      const c = (d.category && menuKeys.includes(d.category)) ? d.category : defCat;
      const qty = Math.max(1, Number(d.quantity)||1);
      if (!single[c]) single[c] = { people:0, packets:0, collected:0, cost:0 };
      single[c].people += qty; // people field represents item count for singles
    }
  });
  // compute packets & monetary values
  const price = (cat:string) => shop.menu?.[cat]?.price || 0;
  const discount = (cat:string) => shop.sharedDiscountPerPerson?.[cat] || 0;
  // Shared collected per category; cost only for default category using appliedSharedPackets
  Object.keys(shared).forEach(cat => {
    const s = shared[cat];
    s.packets = 0; // will set only on defCat below
    s.collected = s.people * Math.max(0, price(cat) - discount(cat));
    s.cost = 0;
  });
  if (defCat) {
    if (!shared[defCat]) shared[defCat] = { people:0, packets:0, collected:0, cost:0 };
    shared[defCat].packets = appliedSharedPackets;
    shared[defCat].cost = appliedSharedPackets * price(defCat);
  }
  // Singles
  Object.keys(single).forEach(cat => {
    const s = single[cat];
    s.packets = s.people; // 1 each
    s.collected = s.people * price(cat);
    s.cost = s.packets * price(cat);
  });
  // totals
  let collectedTotal = 0; let costTotal = 0;
  Object.values(shared).forEach(s => { collectedTotal += s.collected; costTotal += s.cost; });
  Object.values(single).forEach(s => { collectedTotal += s.collected; costTotal += s.cost; });
  // Compute shortage and check same-day withdrawals to cover it
  const poolDeltaRaw = collectedTotal - costTotal; // raw difference BEFORE applying any withdrawals
  const dayLedgerSnap = await db.collection('fund_ledger').where('date','==', date).get();
  let sameDayWithdrawals = 0;
  dayLedgerSnap.forEach(d => { const x:any = d.data(); if (x.type === 'withdrawal') sameDayWithdrawals += Math.max(0, Number(x.amount)||0); });
  const shortage = Math.max(0, costTotal - collectedTotal);
  const coveredByFund = Math.min(shortage, sameDayWithdrawals);
  if (shortage > coveredByFund) {
    throw new functions.https.HttpsError('failed-precondition', 'shortage_present', { shortage, coveredByFund, collectedTotal, costTotal });
  }
  // NEW BEHAVIOR: poolDelta represents ONLY (collected - cost) and does NOT add coveredByFund again.
  // Withdrawals already impact the pool via their own ledger entries, so adding them here double counts.
  const poolDelta = poolDeltaRaw;
  const docData = {
    date,
    shopId,
    categoryBreakdown: { shared, single },
    poolDelta, // raw collected - cost (can be negative if withdrawals were needed)
    collectedTotal,
    costTotal,
    coveredByFund,
    shortage,
    createdAt: FieldValue.serverTimestamp()
  };
  await writingRef.set({ ...docData, pollId, quick: !!poll.quick });
  // ledger entry
  // Only create a surplus collection entry if there is a raw positive difference.
  // (Withdrawals no longer neutralize the poolDelta for the purpose of this entry.)
  if (poolDelta > 0) {
    await db.collection('fund_ledger').add({
      date,
      type: 'collection',
      amount: poolDelta,
      note: 'Employee collection (surplus)',
      pollId,
      by: context.auth?.uid || 'unknown',
      createdAt: FieldValue.serverTimestamp(),
      kind: 'finalize'
    });
  }
  // Update closingBalance snapshot for this day from ops/pool
  try {
    const poolSnap = await db.doc('ops/pool').get();
    const currentBalance = (poolSnap.exists ? (poolSnap.data() as any).currentBalance : 0) || 0;
  await writingRef.set({ closingBalance: currentBalance }, { merge: true });
  } catch {/* ignore */}
  await audit({ type: 'funds_finalize', pollId, date, by: context.auth?.uid || 'unknown', poolDelta, quick: !!poll.quick });
  return { ...docData, pollId, quick: !!poll.quick };
});

// Callable: set user role (admin only)
export const setUserRole = functions.region('us-central1').https.onCall( async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated','login required');
  const role = (context.auth.token as any).role;
  if (role !== 'admin') throw new functions.https.HttpsError('permission-denied','admin required');
  const { uid, newRole } = data as { uid:string; newRole:'user'|'manager'|'admin' };
  if (!uid || !newRole) throw new functions.https.HttpsError('invalid-argument','uid & newRole required');
  await adminAuth.setCustomUserClaims(uid, { role: newRole });
  await db.doc(`users/${uid}`).set({ role: newRole }, { merge: true });
  await audit({ type: 'role_change', targetUid: uid, newRole, by: context.auth.uid });
  return { status:'ok' };
});

// Callable: create withdrawal entry (manager/admin)
export const createWithdrawal = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const { amount, note, pollId } = data as { amount:number; note:string; pollId?:string };
  if (!amount || amount <=0) throw new functions.https.HttpsError('invalid-argument','amount>0 required');
  if (!note) throw new functions.https.HttpsError('invalid-argument','note required');
  await db.collection('fund_ledger').add({
    date: new Date().toISOString().slice(0,10),
    type: 'withdrawal',
    amount,
    note,
    pollId: pollId || null,
    kind: note === 'Shortage Cover' ? 'shortage_cover' : 'manual',
  by: context.auth?.uid || 'unknown',
    createdAt: FieldValue.serverTimestamp()
  });
  await audit({ type: 'funds_withdrawal', amount, note, by: context.auth?.uid || 'unknown' });
  return { status:'ok' };
});

// Callable: rollback shortage cover withdrawals when a poll is terminated before payments finalized
export const rollbackPollWithdrawals = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const { pollId } = data as { pollId:string };
  if (!pollId) throw new functions.https.HttpsError('invalid-argument','pollId required');
  // Fetch ledger entries for today tied to this poll and kind shortage_cover that are not yet finalized
  const today = new Date().toISOString().slice(0,10);
  const snap = await db.collection('fund_ledger').where('date','==', today).where('pollId','==', pollId).where('kind','==','shortage_cover').get();
  const batch = db.batch();
  snap.forEach(d => batch.delete(d.ref));
  if (snap.size>0) await batch.commit();
  await audit({ type:'funds_withdrawal_rollback', pollId, count: snap.size, by: context.auth?.uid || 'unknown' });
  return { status:'ok', removed: snap.size };
});

// Callable: force collection entry (manager/admin)
export const createForceCollection = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const { amount, note } = data as { amount:number; note?:string };
  if (!amount || amount <=0) throw new functions.https.HttpsError('invalid-argument','amount>0 required');
  const n = note && note.trim() ? note.trim() : 'Force Collection';
  await db.collection('fund_ledger').add({
    date: new Date().toISOString().slice(0,10),
    type: 'collection',
    amount,
    note: n,
    by: context.auth?.uid || 'unknown',
    createdAt: FieldValue.serverTimestamp(),
    kind: 'manual'
  });
  await audit({ type: 'funds_collection_manual', amount, note: n, by: context.auth?.uid || 'unknown' });
  return { status:'ok' };
});


// Trigger: notify all users when a poll starts
export const onPollCreate = functions.region('us-central1').firestore.document('polls/{pollId}').onCreate(async (snap, context) => {
  const poll: any = snap.data() || {};
  if (poll.state !== 'open') return;
  await emitNotification({
    eventType: 'poll_started',
    title: 'Lunch Poll Started',
    body: 'Today\'s lunch poll is now open. Submit your vote.',
    audience: 'all',
    pollId: context.params.pollId,
    pollDate: String(poll.date || ''),
    dedupeKey: `poll_started:${context.params.pollId}`,
  });
  await audit({ type: 'poll_started_notify', pollId: context.params.pollId });
});

// Trigger: notify users when poll state changes
export const onPollUpdate = functions.region('us-central1').firestore.document('polls/{pollId}').onUpdate(async (change, context) => {
  const before:any = change.before.data();
  const after:any = change.after.data();
  if (!before || !after) return;
  const stateChanged = before.state !== after.state;
  if (stateChanged) {
    const state = after.state;
    const pollId = context.params.pollId;
    const pollDate = String(after.date || '');
    if (state === 'closed') {
      await emitNotification({
        eventType: 'poll_closed',
        title: 'Lunch Poll Closed',
        body: 'Voting is closed for today.',
        audience: 'all',
        pollId,
        pollDate,
        dedupeKey: `poll_closed:${pollId}`,
      });
    } else if (state === 'ordered') {
      await emitNotification({
        eventType: 'poll_ordered',
        title: 'Lunch Ordered',
        body: 'The lunch order has been placed.',
        audience: 'all',
        pollId,
        pollDate,
        dedupeKey: `poll_ordered:${pollId}`,
      });
    } else if (state === 'en_route') {
      await emitNotification({
        eventType: 'poll_en_route',
        title: 'Lunch On The Way',
        body: 'Lunch is en route.',
        audience: 'all',
        pollId,
        pollDate,
        dedupeKey: `poll_en_route:${pollId}`,
      });
    } else if (state === 'delivered') {
      await emitNotification({
        eventType: 'poll_delivered',
        title: 'Lunch Delivered',
        body: 'Lunch has arrived.',
        audience: 'voters',
        pollId,
        pollDate,
        dedupeKey: `poll_delivered:${pollId}`,
      });
    } else if (state === 'terminated') {
      await emitNotification({
        eventType: 'poll_terminated',
        title: 'Poll Terminated',
        body: 'Current poll has been terminated by management.',
        audience: 'manager_admin',
        pollId,
        pollDate,
        dedupeKey: `poll_terminated:${pollId}`,
      });
    }
    await audit({ type: 'poll_state', pollId: context.params.pollId, state });
  }
  // Recompute next actions when state changes or timings change
  const timingChanged = before.closeAt !== after.closeAt || before.openAt !== after.openAt;
  if (ENABLE_AUTOMATION && (stateChanged || timingChanged)) {
    try { await recomputeAndStoreNextActions(); } catch {/* ignore */}
  }
});

// Callable: subscribe an array of FCM registration tokens to the 'lunch' topic
export const subscribeLunchTopic = functions.region('us-central1').https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated','login required');
  const tokens: string[] = data.tokens;
  if (!Array.isArray(tokens) || tokens.length===0) throw new functions.https.HttpsError('invalid-argument','tokens required');
  try {
    await getMessaging().subscribeToTopic(tokens, 'lunch');
  } catch (e:any) { throw new functions.https.HttpsError('internal', e.message || 'subscribe failed'); }
  return { status:'ok', count: tokens.length };
});

// Callable: send reminder to users who haven't voted yet (manager/admin only)
export const remindNonVoters = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const { date } = currentColomboDateAndTime();
  const poll = pickPrimaryPoll(await listPollsForDate(date));
  if (!poll) return { status:'no_poll' };
  const result = await emitNotification({
    eventType: 'manager_remind_non_voters',
    title: 'Lunch Vote Reminder',
    body: 'Please submit your lunch vote soon.',
    audience: 'non_voters',
    pollId: poll.id,
    pollDate: date,
    by: context.auth?.uid || 'unknown',
    dedupeKey: `manual_non_voter_reminder:${poll.id}:${Date.now()}`,
  });
  return { status: result.skipped ? 'skipped' : 'sent', count: (result as any).recipients || 0 };
});

// Callable: ensureOwnerAdmin - if the caller email matches owner and lacks admin claim, set it.
async function enableGpt5Preview(uid: string) {
  try {
    await db.doc('settings/global').set({
      'features.gpt5CodexPreview': true,
      'features.gpt5CodexPreviewEnabledAt': FieldValue.serverTimestamp(),
      'features.gpt5CodexPreviewEnabledBy': uid,
    }, { merge: true });
  } catch { /* ignore */ }
}

async function ensureOwnerAdminCore(uid: string, tokenEmail?: string | null) {
  let email = (tokenEmail || '').toLowerCase();
  if (!email) {
    try {
      const userRecord = await adminAuth.getUser(uid);
      email = (userRecord.email || '').toLowerCase();
    } catch {
      email = '';
    }
  }
  if (email !== OWNER_EMAIL) {
    return { status: 'ignored', ownerEmail: OWNER_EMAIL, email };
  }
  try {
    const userRecord = await adminAuth.getUser(uid);
    const claims = (userRecord.customClaims || {}) as Record<string, any>;
    if (claims.role === 'admin') {
      await enableGpt5Preview(uid);
      return { status: 'already_admin', ownerEmail: OWNER_EMAIL, email };
    }
    await adminAuth.setCustomUserClaims(uid, { ...claims, role: 'admin' });
  } catch (e:any) {
    // Ignored – fallback doc update still grants UI access and token refresh will retry claims
  }
  await db.doc(`users/${uid}`).set({ role: 'admin' }, { merge: true });
  await audit({ type: 'role_change', targetUid: uid, newRole: 'admin', by: uid, note: 'ensureOwnerAdmin' });
  await enableGpt5Preview(uid);
  return { status: 'upgraded', ownerEmail: OWNER_EMAIL, email };
}

export const ensureOwnerAdmin = functions.region('us-central1').https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated','login required');
  const uid = context.auth.uid;
  const tokenEmail = ((context.auth.token as any).email || '').toLowerCase();
  return ensureOwnerAdminCore(uid, tokenEmail);
});

export const ensureOwnerAdminHttp = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  if (req.method !== 'POST') {
    res.status(405).json({ error: 'method_not_allowed' });
    return;
  }
  const authHeader = req.get('authorization') || '';
  if (!authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'missing_auth' });
    return;
  }
  const idToken = authHeader.slice('Bearer '.length);
  try {
    const decoded = await adminAuth.verifyIdToken(idToken);
    const result = await ensureOwnerAdminCore(decoded.uid, decoded.email || null);
    res.json(result);
  } catch (err:any) {
    res.status(401).json({ error: 'invalid_token', message: err?.message });
  }
}));

// Diagnostic callable to inspect current role sources
export const debugRole = functions.region('us-central1').https.onCall(async (data, context) => {
  if (!context.auth) throw new functions.https.HttpsError('unauthenticated','login required');
  const uid = context.auth.uid;
  const userRecord = await adminAuth.getUser(uid);
  const email = (userRecord.email || '').toLowerCase();
  const tokenRole = (context.auth.token as any).role || null;
  const userDocSnap = await db.doc(`users/${uid}`).get();
  const docRole = userDocSnap.exists ? (userDocSnap.data() as any).role : null;
  return { email, tokenRole, docRole, ownerEmail: OWNER_EMAIL, matchesOwner: email === OWNER_EMAIL };
});

// Firestore trigger: track settings changes (global)
export const onSettingsUpdate = functions.region('us-central1').firestore.document('settings/global').onUpdate(async (change) => {
  const before: any = change.before.data() || {};
  const after: any = change.after.data() || {};
  const keys = new Set<string>([...Object.keys(before), ...Object.keys(after)]);
  for (const k of keys) {
    const prev = before[k];
    const next = after[k];
    const changed = JSON.stringify(prev) !== JSON.stringify(next);
    if (!changed) continue;
    // Avoid logging volatile fields if any
    await audit({ type: 'settings_update', field: k, from: sanitize(prev), to: sanitize(next) });
  }
  // Recompute schedule whenever settings change (only if automation enabled)
  if (ENABLE_AUTOMATION) {
    try { await recomputeAndStoreNextActions(); } catch {/* ignore */}
  }
});

export const onSettingsCreate = functions.region('us-central1').firestore.document('settings/global').onCreate(async () => {
  if (ENABLE_AUTOMATION) {
    try { await recomputeAndStoreNextActions(); } catch {/* ignore */}
  }
});

// Firestore triggers: track shop lifecycle and edits
export const onShopCreate = functions.region('us-central1').firestore.document('shops/{shopId}').onCreate(async (snap, ctx) => {
  const d: any = snap.data();
  await audit({ type: 'shop_create', shopId: ctx.params.shopId, name: d?.name });
});

export const onShopUpdate = functions.region('us-central1').firestore.document('shops/{shopId}').onUpdate(async (change, ctx) => {
  const before: any = change.before.data() || {};
  const after: any = change.after.data() || {};
  const fields: string[] = [];
  if (before.isActive !== after.isActive) fields.push('isActive');
  if (JSON.stringify(before.phoneNumbers||[]) !== JSON.stringify(after.phoneNumbers||[])) fields.push('phoneNumbers');
  if (JSON.stringify(before.menu||{}) !== JSON.stringify(after.menu||{})) fields.push('menu');
  if (JSON.stringify(before.sharedDiscountPerPerson||{}) !== JSON.stringify(after.sharedDiscountPerPerson||{})) fields.push('sharedDiscountPerPerson');
  await audit({ type: 'shop_update', shopId: ctx.params.shopId, fields });
});

export const onShopDelete = functions.region('us-central1').firestore.document('shops/{shopId}').onDelete(async (snap, ctx) => {
  await audit({ type: 'shop_delete', shopId: ctx.params.shopId });
});

// Maintain a running pool balance in ops/pool on each ledger entry
export const onFundLedgerCreate = functions.region('us-central1').firestore.document('fund_ledger/{id}').onCreate(async (snap, ctx) => {
  const d: any = snap.data() || {};
  const amount = Number(d.amount) || 0;
  const type = String(d.type || 'collection');
  // Treat withdrawals as negative, collections (and adjustments with negative amounts) as their numeric value
  const delta = type === 'withdrawal' ? -Math.abs(amount) : amount;
  const ref = db.doc('ops/pool');
  await db.runTransaction(async tx => {
    const cur = await tx.get(ref);
    const prev = cur.exists ? ((cur.data() as any).currentBalance || 0) : 0;
    tx.set(ref, { currentBalance: prev + delta, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
  });
  await audit({ type: 'pool_balance_update', delta, entryId: ctx.params.id });
});

// Sanitize large objects to a placeholder string for audit readability
function sanitize(v: any) {
  try {
    if (v === null || v === undefined) return v;
    if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') return v;
    const s = JSON.stringify(v);
    // truncate long payloads
    return s.length > 200 ? s.slice(0, 200) + '…' : v;
  } catch { return '[object]'; }
}

// =====================
// Next Actions Scheduler
// =====================

type NextActionsDoc = {
  date: string; // YYYY-MM-DD (Asia/Colombo)
  nextOpenAt: number | null;
  nextClosingSoonAt: number | null;
  nextCloseAt: number | null;
  nextEnRouteAt: number | null;
  nextDeliveredAt: number | null;
  doneOpen?: boolean;
  doneClosingSoon?: boolean;
  doneClose?: boolean;
  doneEnRoute?: boolean;
  doneDelivered?: boolean;
  pollId?: string | null;
  planToken?: string;
  lastComputedAt: FirebaseFirestore.FieldValue | number;
};

function tzNowColombo() {
  const tz = 'Asia/Colombo';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  const baseStr = now.toLocaleDateString('en-US', { timeZone: tz });
  return { tz, now, dateStr, baseStr };
}

function nextEnabledDate(base: Date, days: string[] | undefined): Date {
  // days are strings '0'-'6' (Sun..Sat). Empty or undefined means all days allowed.
  if (!days || days.length === 0) return base;
  const tz = 'Asia/Colombo';
  for (let i = 0; i < 8; i++) {
    const d = new Date(base);
    d.setDate(base.getDate() + i);
    const weekday = new Date(d.toLocaleDateString('en-US', { timeZone: tz }) + ' 00:00:00 GMT+0530').getDay().toString();
    if (days.includes(weekday)) return d;
  }
  return base; // fallback today
}

async function computeNextActions(nowInput?: Date): Promise<NextActionsDoc> {
  const sSnap = await db.doc('settings/global').get();
  const { tz } = tzNowColombo();
  const now = nowInput || new Date();
  if (!sSnap.exists) {
    const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
    return { date: dateStr, nextOpenAt: null, nextClosingSoonAt: null, nextCloseAt: null, nextEnRouteAt: null, nextDeliveredAt: null, lastComputedAt: FieldValue.serverTimestamp() };
  }
  const settings: any = sSnap.data();
  const openTime: string = settings.pollOpenTime || '08:30';
  const closeTime: string = settings.pollCloseTime || '11:30';
  const autoEnrouteTime: string = settings.autoEnrouteTime || '12:30';
  const autoDeliveredTime: string = settings.autoDeliveredTime || '13:00';
  const days: string[] = settings.pollDaysOfWeek || [];
  // Find next eligible day (today or later)
  const todayColombo = new Date(now.toLocaleDateString('en-US', { timeZone: tz }) + ' 00:00:00 GMT+0530');
  const targetDay = nextEnabledDate(todayColombo, days);
  const baseStr = targetDay.toLocaleDateString('en-US', { timeZone: tz });
  const dateStr = targetDay.toLocaleDateString('en-CA', { timeZone: tz });
  const openAt = new Date(baseStr + ' ' + openTime + ':00 GMT+0530').getTime();
  const closeAt = new Date(baseStr + ' ' + closeTime + ':00 GMT+0530').getTime();
  const closingSoonAt = closeAt - 5 * 60 * 1000;
  const enRouteAt = new Date(baseStr + ' ' + autoEnrouteTime + ':00 GMT+0530').getTime();
  const deliveredAt = new Date(baseStr + ' ' + autoDeliveredTime + ':00 GMT+0530').getTime();
  // If all times already passed for today, roll to next eligible day
  const nowTs = new Date().getTime();
  let finalDateStr = dateStr;
  let finalBaseStr = baseStr;
  let _openAt = openAt, _closeAt = closeAt, _closingSoonAt = closingSoonAt, _enRouteAt = enRouteAt, _deliveredAt = deliveredAt;
  if (nowTs > Math.max(closeAt, deliveredAt)) {
    const tomorrow = new Date(todayColombo);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const nextDay = nextEnabledDate(tomorrow, days);
    finalDateStr = nextDay.toLocaleDateString('en-CA', { timeZone: tz });
    finalBaseStr = nextDay.toLocaleDateString('en-US', { timeZone: tz });
    _openAt = new Date(finalBaseStr + ' ' + openTime + ':00 GMT+0530').getTime();
    _closeAt = new Date(finalBaseStr + ' ' + closeTime + ':00 GMT+0530').getTime();
    _closingSoonAt = _closeAt - 5 * 60 * 1000;
    _enRouteAt = new Date(finalBaseStr + ' ' + autoEnrouteTime + ':00 GMT+0530').getTime();
    _deliveredAt = new Date(finalBaseStr + ' ' + autoDeliveredTime + ':00 GMT+0530').getTime();
  }
  return {
    date: finalDateStr,
    nextOpenAt: _openAt,
    nextClosingSoonAt: _closingSoonAt,
    nextCloseAt: _closeAt,
    nextEnRouteAt: _enRouteAt,
    nextDeliveredAt: _deliveredAt,
    doneOpen: false,
    doneClosingSoon: false,
    doneClose: false,
    doneEnRoute: false,
    doneDelivered: false,
    pollId: null,
    planToken: crypto.randomBytes(12).toString('hex'),
    lastComputedAt: FieldValue.serverTimestamp(),
  };
}

async function recomputeAndStoreNextActions() {
  const doc = await computeNextActions();
  await db.doc('ops/next_actions').set(doc, { merge: true });
  // Best-effort Cloud Tasks scheduling (prod); safe to skip if lib/queue not available
  try { await scheduleAllTasks(doc); } catch {/* ignore */}
}

async function performDueNextActions() {
  const ref = db.doc('ops/next_actions');
  let snap = await ref.get();
  if (!snap.exists) { await recomputeAndStoreNextActions(); snap = await ref.get(); }
  const data = (snap.data() || {}) as NextActionsDoc;
  const now = Date.now();
  const ensurePoll = async (): Promise<{ id: string; state: string; ref: FirebaseFirestore.DocumentReference; data: any } | null> => {
    const polls = await listPollsForDate(data.date);
    const d = pickPrimaryPoll(polls);
    if (!d) return null;
    return { id: d.id, state: (d.data as any).state, ref: d.ref, data: d.data };
  };
  let changed = false;
  // Open
  if (!data.doneOpen && (data.nextOpenAt ?? Infinity) <= now) {
    const polls = await listPollsForDate(data.date);
    const existingPrimary = pickPrimaryPoll(polls);
    if (!existingPrimary) {
      const settingsSnap = await db.doc('settings/global').get();
      const settings: any = settingsSnap.exists ? settingsSnap.data() : {};
      const refPoll = await db.collection('polls').add({
        date: data.date,
        state: 'open',
        openAt: data.nextOpenAt,
        closeAt: data.nextCloseAt,
        shopId: settings.defaultShopId || null,
        adequacyPeoplePerPacket: settings.adequacyPeoplePerPacket || 1.45,
        counts: { brought: 0, shared: 0, single: 0 },
        calc: {}
      });
      await audit({ type: 'poll_opened_auto_next', pollId: refPoll.id });
      await ref.set({ doneOpen: true, pollId: refPoll.id }, { merge: true });
      changed = true;
    } else {
      await ref.set({ doneOpen: true, pollId: existingPrimary.id }, { merge: true });
      changed = true;
    }
  }
  // Closing soon
  if (!data.doneClosingSoon && (data.nextClosingSoonAt ?? Infinity) <= now) {
    const info = await ensurePoll();
    if (info && info.state === 'open') {
      await info.ref.update({ state: 'closing_soon' });
      await audit({ type: 'poll_mark_closing_soon_auto_next', pollId: info.id });
    }
    await ref.set({ doneClosingSoon: true }, { merge: true });
    changed = true;
  }
  // Close
  if (!data.doneClose && (data.nextCloseAt ?? Infinity) <= now) {
    const info = await ensurePoll();
    if (info && (info.state === 'open' || info.state === 'closing_soon')) {
      await info.ref.update({ state: 'closed' });
      await audit({ type: 'poll_closed_auto_next', pollId: info.id });
    }
    await ref.set({ doneClose: true }, { merge: true });
    changed = true;
  }
  // En Route
  if (!data.doneEnRoute && (data.nextEnRouteAt ?? Infinity) <= now) {
    const info = await ensurePoll();
    if (info && info.state === 'ordered') {
      await info.ref.update({ state: 'en_route', enRouteAt: now });
      await audit({ type: 'poll_en_route_auto_next', pollId: info.id });
    }
    await ref.set({ doneEnRoute: true }, { merge: true });
    changed = true;
  }
  // Delivered
  if (!data.doneDelivered && (data.nextDeliveredAt ?? Infinity) <= now) {
    const info = await ensurePoll();
    if (info && info.state === 'en_route') {
      await info.ref.update({ state: 'delivered', deliveredAt: now });
      await audit({ type: 'poll_delivered_auto_next', pollId: info.id });
    }
    await ref.set({ doneDelivered: true }, { merge: true });
    changed = true;
  }
  // If we executed anything or the day passed, recompute for next cycle when all done
  if (changed || now > Math.max(data.nextCloseAt || 0, data.nextDeliveredAt || 0)) {
    await recomputeAndStoreNextActions();
  }
  await processScheduledReminders();
}

export const nextActionsTick = functions
  .region('us-central1')
  .pubsub.schedule('* * * * *')
  .timeZone('Asia/Colombo')
  .onRun(async () => { if (ENABLE_AUTOMATION) { await performDueNextActions(); } return null; });

export const getNextActions = functions.region('us-central1').https.onCall(async () => {
  if (!ENABLE_AUTOMATION) return { disabled: true };
  const snap = await db.doc('ops/next_actions').get();
  if (!snap.exists) { await recomputeAndStoreNextActions(); }
  const latest = (await db.doc('ops/next_actions').get()).data() as any;
  return latest || null;
});

// Dev/ops HTTP endpoints for manual control
export const nextActionsTickHttp = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  if (!ENABLE_AUTOMATION) { res.status(410).json({ error: 'automation_disabled' }); return; }
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  await performDueNextActions();
  res.json({ status: 'ok' });
}));

export const recomputeNextActionsHttp = functions.region('us-central1').https.onRequest(withCors(async (req, res) => {
  if (!ENABLE_AUTOMATION) { res.status(410).json({ error: 'automation_disabled' }); return; }
  const secret = req.get('x-cron-secret');
  if (!CRON_SECRET || secret !== CRON_SECRET) { res.status(401).send('unauthorized'); return; }
  const devFast = (req.query.devFast === '1' || req.query.devFast === 'true') && IS_EMULATOR;
  if (!devFast) {
    await recomputeAndStoreNextActions();
    res.json({ status: 'recomputed' });
    return;
  }
  // Emulator-only: create a fast schedule for the next 2 minutes
  const now = Date.now();
  const tz = 'Asia/Colombo';
  const dateStr = new Date().toLocaleDateString('en-CA', { timeZone: tz });
  const plan = {
    date: dateStr,
    nextOpenAt: now + 5_000,
    nextClosingSoonAt: now + 30_000,
    nextCloseAt: now + 60_000,
    nextEnRouteAt: now + 90_000,
    nextDeliveredAt: now + 120_000,
    doneOpen: false,
    doneClosingSoon: false,
    doneClose: false,
    doneEnRoute: false,
    doneDelivered: false,
    pollId: null,
    planToken: crypto.randomBytes(12).toString('hex'),
    lastComputedAt: FieldValue.serverTimestamp(),
  } as any;
  await db.doc('ops/next_actions').set(plan, { merge: true });
  res.json({ status: 'recomputed_fast', until: plan.nextDeliveredAt });
}));

// ---------- Cloud Tasks helpers (optional, prod) ----------
async function scheduleHttpTask(url: string, scheduleTimeMs: number, planToken?: string) {
  // Dynamically import to avoid local dev dependency; skip if not available
  let CloudTasksClient: any = null;
  try {
    // @ts-ignore optional dependency in prod only
    CloudTasksClient = (await import('@google-cloud/tasks')).CloudTasksClient as any;
  } catch { return; }
  if (!CloudTasksClient) return;
  const project = process.env.GCP_PROJECT || process.env.GCLOUD_PROJECT || (process.env.FIREBASE_CONFIG ? JSON.parse(process.env.FIREBASE_CONFIG).projectId : undefined);
  const location = 'us-central1';
  const queue = process.env.TASKS_QUEUE_ID || 'lunch-automation';
  if (!project) return;
  const client = new CloudTasksClient();
  const parent = client.queuePath(project, location, queue);
  const headers: Record<string,string> = { 'Content-Type': 'application/json' };
  if (CRON_SECRET) headers['x-cron-secret'] = CRON_SECRET;
  if (planToken) headers['x-plan-token'] = planToken;
  const task = {
    httpRequest: {
      httpMethod: 'POST', url,
      headers,
      body: Buffer.from(JSON.stringify({ planToken })).toString('base64')
    },
    scheduleTime: { seconds: Math.floor(scheduleTimeMs / 1000) }
  } as any;
  try { await client.createTask({ parent, task }); } catch { /* ignore */ }
}

async function scheduleAllTasks(na: NextActionsDoc) {
  const project = process.env.GCP_PROJECT || process.env.GCLOUD_PROJECT;
  if (!project) return;
  const region = 'us-central1';
  const base = `https://${region}-${project}.cloudfunctions.net`;
  const token = na.planToken;
  const items: Array<[number|null,string]> = [
    [na.nextOpenAt,        `${base}/openPollForToday`],
    [na.nextClosingSoonAt, `${base}/markClosingSoon`],
    [na.nextCloseAt,       `${base}/closePoll`],
    [na.nextEnRouteAt,     `${base}/markEnRouteIfOrdered`],
    [na.nextDeliveredAt,   `${base}/markDeliveredIfEnRoute`]
  ];
  for (const [when, url] of items) {
    if (!when) continue;
    await scheduleHttpTask(url, when, token);
  }
}
