#!/usr/bin/env node
/**
 * Seed Firestore Auth and data into the emulators using Admin SDK.
 * Rich dataset: users, shops, settings, multiple days of polls + votes,
 * funds summaries with balances, and fund_ledger transactions.
 *
 * Updated (multi-poll support):
 *  - Creates a canonical daily poll (funds/{date}) plus (on alternating days) a quick poll
 *    whose summary is stored at funds/{date}-{pollId} with quick:true.
 *  - Adds pollId and quick flags to funds docs to mirror new history model.
 *
 * Env options:
 *   SEED_OWNER_EMAIL=nimnada@ideahub.lk
 *   SEED_DAYS=7           # number of days including today
 *   SEED_CLEAR=1          # wipe target collections before seeding
 *   TZ=Asia/Colombo       # optional (default Asia/Colombo)
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

function fmtDate(d, tz) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(d);
}

function addDays(base, delta) {
  const d = new Date(base.getTime());
  d.setDate(d.getDate() + delta);
  return d;
}

(async () => {
  try {
    // Point Admin SDK at emulators
    if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8082';
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
    if (!process.env.GOOGLE_CLOUD_PROJECT) process.env.GOOGLE_CLOUD_PROJECT = 'ideahub-lunch';

    // No credentials needed for emulators
    initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
    const db = getFirestore();
    const auth = getAuth();

    const ownerEmail = process.env.SEED_OWNER_EMAIL || 'nimnada@ideahub.lk';
    const days = Number(process.env.SEED_DAYS || 7);
    const tz = process.env.TZ || 'Asia/Colombo';
    const doClear = (process.env.SEED_CLEAR || '0') === '1';

    // Optional cleanup for deterministic seeds
    if (doClear) {
      const clearCol = async (name) => {
        const snap = await db.collection(name).get();
        const batchSize = 400;
        for (let i = 0; i < snap.docs.length; i += batchSize) {
          const slice = snap.docs.slice(i, i + batchSize);
          const batch = db.batch();
          slice.forEach(d => batch.delete(d.ref));
          await batch.commit();
        }
        console.log(`Cleared ${snap.size} from ${name}`);
      };
      // polls with subcollection votes
      const polls = await db.collection('polls').get();
      for (const p of polls.docs) {
        const vs = await p.ref.collection('votes').get();
        const batchSize = 400;
        for (let i = 0; i < vs.docs.length; i += batchSize) {
          const slice = vs.docs.slice(i, i + batchSize);
          const batch = db.batch();
          slice.forEach(v => batch.delete(v.ref));
          await batch.commit();
        }
      }
      await clearCol('polls');
      for (const c of ['settings','shops','funds','fund_ledger','users','audit_logs']) {
        await clearCol(c);
      }
    }

    // Users (admin/manager/user)
    const ensureUser = async (email, role, displayName) => {
      let u;
      try { u = await auth.getUserByEmail(email); } catch { u = await auth.createUser({ email, emailVerified: true, password: 'Password123!', displayName }); }
      const normalizedRole = role === 'member' ? 'user' : role;
      await auth.setCustomUserClaims(u.uid, { role: normalizedRole });
      await db.collection('users').doc(u.uid).set({ email, role: normalizedRole, displayName, photoURL: '' }, { merge: true });
      return u.uid;
    };

    const adminUid = await ensureUser(ownerEmail, 'admin', 'Owner Admin');
    const managerUid = await ensureUser('manager@ideahub.lk', 'manager', 'Manager User');
    const memberUid = await ensureUser('member@ideahub.lk', 'user', 'Member User');

    // Settings/global (include extended fields to mirror prod screenshots)
    const defaultShopId = 'mainShop';
    await db.doc('settings/global').set({
      ownerEmail,
      adequacyPeoplePerPacket: 1.45,
      pollOpenTime: '08:30',
      pollCloseTime: '15:00',
      autoEnrouteTime: '15:05',
      autoDeliveredTime: '15:08',
      managerFirstReminderTime: '14:45',
      managerFinalReminderTime: '14:46',
      pollDaysOfWeek: ['1','2','3','4','5','0','6'],
      pollReminderTimes: ['08:00','09:30','10:30','11:30','11:45'],
      defaultShopId,
      'features.gpt5CodexPreview': true,
      'features.gpt5CodexPreviewEnabledAt': FieldValue.serverTimestamp(),
      'features.gpt5CodexPreviewEnabledBy': adminUid,
    }, { merge: true });

    // Shops (two shops)
    await db.doc('shops/mainShop').set({
      name: 'Food City Shop', isActive: true,
      menu: { Chicken: { price: 250, enabled: true } },
      sharedDiscountPerPerson: { Chicken: 50 },
      phoneNumbers: [],
      defaultCategory: 'Chicken',
    }, { merge: true });
    await db.doc('shops/altShop').set({
      name: 'Spicy Hub', isActive: true,
      menu: { Rice: { price: 300, enabled: true }, Veg: { price: 200, enabled: true } },
      sharedDiscountPerPerson: { Rice: 30, Veg: 20 },
      phoneNumbers: ['0771234567'],
      defaultCategory: 'Veg',
    }, { merge: true });

    // Helper: create a poll doc with optional votes
    const createPoll = async ({ date, state, shopId, openAt, closeAt, orderedAt, enrouteAt, deliveredAt, quick=false }, addVotes = true) => {
      const pollRef = await db.collection('polls').add({
        date, state, shopId,
        openAt: openAt || Date.now(),
        closeAt: closeAt || (Date.now() + 60*60*1000),
        orderedAt: orderedAt || null,
        enrouteAt: enrouteAt || null,
        deliveredAt: deliveredAt || null,
        adequacyPeoplePerPacket: 1.45,
        counts: { brought: 0, shared: 0, single: 0 },
        calc: { appliedSharedPackets: 0 },
        quick,
      });
      if (!addVotes) return pollRef;
      // fabricate votes
      const opts = ['brought','shared','single'];
      const voters = [adminUid, managerUid, memberUid];
      const getUser = async (uid) => {
        try { return await auth.getUser(uid); } catch { return null; }
      };
      const counts = { brought:0, shared:0, single:0 };
      for (const uid of voters) {
        const choice = opts[Math.floor(Math.random()*opts.length)];
        const u = await getUser(uid);
        await pollRef.collection('votes').doc(uid).set({
          choice,
          category: 'Chicken',
          updatedAt: Date.now(),
          email: u?.email || null,
          displayName: u?.displayName || null,
          photoURL: u?.photoURL || null,
        });
        counts[choice]++;
      }
      await pollRef.set({ counts }, { merge: true });
      return pollRef;
    };

    // Funds summary and ledger per poll/date (supports multi-poll day)
    const createFundsAndLedgerForPoll = async (date, shopId, pollRef, { quick=false, canonical=false }) => {
      // Randomized but consistent-ish values
      const collectedTotal = 700 + Math.floor(Math.random()*500); // employee payments
      const costTotal = 600 + Math.floor(Math.random()*600);       // order cost
      const packets = 6 + Math.floor(Math.random()*6);
      const poolDelta = collectedTotal - costTotal;
      const shortage = Math.max(0, costTotal - collectedTotal);

      // Ledger entries reflect only pool movements:
      // - If shortage: simulate a shortage-cover withdrawal linked to this poll
      // - If surplus: simulate a collection (surplus) entry
      if (shortage > 0) {
        await db.collection('fund_ledger').add({
          date,
          type: 'withdrawal',
          amount: shortage,
          note: 'Shortage Cover',
          pollId: pollRef?.id || null,
          createdAt: FieldValue.serverTimestamp(),
          kind: 'shortage_cover'
        });
      } else if (poolDelta > 0) {
        await db.collection('fund_ledger').add({
          date,
          type: 'collection',
          amount: poolDelta,
          note: 'Employee collection (surplus)',
          pollId: pollRef?.id || null,
          createdAt: FieldValue.serverTimestamp(),
          kind: 'finalize'
        });
      }

      // compute balance from all previous ledger entries for demonstration
      const allLedger = await db.collection('fund_ledger').orderBy('createdAt').get();
      let balance = 0;
      allLedger.forEach(d => {
        const { type, amount } = d.data();
        if (typeof amount === 'number') balance += (type === 'collection' ? amount : -amount);
      });

      // Determine doc id: canonical funds/{date} for first poll, otherwise funds/{date}-{pollId}
      const docId = canonical ? date : `${date}-${pollRef.id}`;
      await db.collection('funds').doc(docId).set({
        date,
        shopId,
        packets,
        poolDelta,
        // new schema
        collectedTotal,
        costTotal,
        coveredByFund: shortage,
        shortage,
        closingBalance: balance,
        pollId: pollRef.id,
        quick: !!quick,
        // legacy names (for History page compatibility)
        collection: collectedTotal,
        cost: costTotal,
      }, { merge: true });
    };

    // Create data for today and previous N-1 days
    const today = new Date();
    for (let i = 0; i < days; i++) {
      const d = addDays(today, -i);
      const ymd = fmtDate(d, tz);
      const shopId = i % 2 === 0 ? 'mainShop' : 'altShop';

      // rotate states across days to cover all flows
      const states = ['open','closing','closed','ordered','en_route','delivered'];
      const state = states[i % states.length];

      let openAt, closeAt, orderedAt=null, enrouteAt=null, deliveredAt=null;
      const baseTs = d.getTime();
      openAt = baseTs + 8*60*60*1000;     // 08:00
      closeAt = baseTs + 15*60*60*1000;   // 15:00
      if (['ordered','en_route','delivered'].includes(state)) orderedAt = baseTs + 15.1*60*60*1000;
      if (['en_route','delivered'].includes(state)) enrouteAt = baseTs + 15.3*60*60*1000;
      if (state === 'delivered') deliveredAt = baseTs + 15.5*60*60*1000;

  const pollRef = await createPoll({ date: ymd, state, shopId, openAt, closeAt, orderedAt, enrouteAt, deliveredAt, quick:false }, true);

      // Seed payments for non-brought voters (simulate that they paid) only for ordered/delivered states
      if (['ordered','en_route','delivered'].includes(state)) {
        try {
          const shopSnap = await db.doc(`shops/${shopId}`).get();
          const shop = shopSnap.exists ? shopSnap.data() : { menu:{}, sharedDiscountPerPerson:{} };
          const price = (cat) => (shop.menu?.[cat]?.price) || 0;
          const discount = (cat) => (shop.sharedDiscountPerPerson?.[cat]) || 0;
          const votes = await pollRef.collection('votes').get();
            for (const v of votes.docs) {
              const d = v.data();
              if (d.choice === 'brought') continue;
              let amount = 0;
              if (d.choice === 'single') amount = price(d.category||'Chicken');
              if (d.choice === 'shared') amount = Math.max(0, price(d.category||'Chicken') - discount(d.category||'Chicken'));
              await pollRef.collection('payments').doc(v.id).set({
                email: d.email || null,
                amount,
                choice: d.choice,
                ts: Date.now()
              });
            }
            // Mark payments finalized for delivered polls to emulate completed day (can be re-finalized in UI)
            if (state === 'delivered') {
              await pollRef.set({ paymentsFinalized: true, paymentsFinalizedAt: Date.now() - 5*60*1000 }, { merge: true });
            }
        } catch (e) { console.warn('Seed payments error', e); }
      }

      // Canonical daily funds summary
      await createFundsAndLedgerForPoll(ymd, shopId, pollRef, { canonical:true, quick:false });

      // On alternating days create an additional quick poll & summary to exercise multi-poll history
      if (i % 2 === 0) {
        const quickMinutes = 30;
        const quickOpen = baseTs + 16*60*60*1000; // 16:00
        const quickClose = quickOpen + quickMinutes*60*1000;
        const quickPollRef = await createPoll({ date: ymd, state: 'delivered', shopId, openAt: quickOpen, closeAt: quickClose, orderedAt: quickOpen+5*60*1000, enrouteAt: quickOpen+10*60*1000, deliveredAt: quickOpen+15*60*1000, quick:true }, true);
        // Mark payments finalized for quick poll
        await quickPollRef.set({ paymentsFinalized: true, paymentsFinalizedAt: Date.now() - 2*60*1000 }, { merge: true });
        await createFundsAndLedgerForPoll(ymd, shopId, quickPollRef, { canonical:false, quick:true });
      }
    }

    // Audit logs example
    await db.collection('audit_logs').add({
      type: 'settings_update',
      note: 'bulk_save',
      by: adminUid,
      at: new Date().toISOString(),
    });

    // Initialize ops/pool.currentBalance from all ledger entries just written
    try {
      const allLedger = await db.collection('fund_ledger').get();
      let cur = 0;
      allLedger.forEach(d => {
        const { type, amount } = d.data();
        if (typeof amount !== 'number') return;
        cur += (type === 'withdrawal') ? -Math.abs(amount) : amount;
      });
      await db.doc('ops/pool').set({ currentBalance: cur, updatedAt: FieldValue.serverTimestamp() }, { merge: true });
    } catch {/* ignore */}

    console.log(`Emulator rich seed completed. Admin user: ${ownerEmail}. Days: ${days}.`);
  } catch (e) {
    console.error('Seed failed:', e);
    process.exit(1);
  }
})();
