#!/usr/bin/env node
/**
 * Prepare a "production-like" empty Firestore on the local emulator.
 *
 * What it does by default:
 *  - Connects to local Firestore/Auth emulators (safety guard: refuses to run against prod)
 *  - Wipes all known collections and subcollections (polls/votes, polls/payments, etc.)
 *  - Leaves NO documents (Firestore is schemaless; empty collections are not visible).
 *
 * What it seeds afterward (always):
 *  - Minimal essentials required by the app:
 *      settings/global, shops/mainShop, ops/pool (currentBalance=0), users/<ownerUid?> doc
 *    Note: The "users" doc seeded is metadata only (does not grant auth claims).
 *
 * Safety:
 *  - Will exit if FIRESTORE_EMULATOR_HOST is not detected unless ALLOW_PROD=1 is set
 *    (to avoid accidental data loss in production).
 */

const { initializeApp } = require('firebase-admin/app');
const { getFirestore, FieldValue } = require('firebase-admin/firestore');
const { getAuth } = require('firebase-admin/auth');

async function deleteAllInCollection(db, collectionPath) {
  const snap = await db.collection(collectionPath).get();
  if (snap.empty) return 0;
  const batchSize = 400;
  let deleted = 0;
  for (let i = 0; i < snap.docs.length; i += batchSize) {
    const slice = snap.docs.slice(i, i + batchSize);
    const batch = db.batch();
    slice.forEach((doc) => batch.delete(doc.ref));
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

async function clearPollsAndSubcollections(db) {
  const pollsSnap = await db.collection('polls').get();
  let votesDeleted = 0;
  let paymentsDeleted = 0;
  for (const p of pollsSnap.docs) {
    const votesSnap = await p.ref.collection('votes').get();
    if (!votesSnap.empty) {
      const batchSize = 400;
      for (let i = 0; i < votesSnap.docs.length; i += batchSize) {
        const slice = votesSnap.docs.slice(i, i + batchSize);
        const batch = db.batch();
        slice.forEach((v) => batch.delete(v.ref));
        await batch.commit();
        votesDeleted += slice.length;
      }
    }
    const paymentsSnap = await p.ref.collection('payments').get().catch(() => ({ empty: true, docs: [] }));
    if (!paymentsSnap.empty) {
      const batchSize = 400;
      for (let i = 0; i < paymentsSnap.docs.length; i += batchSize) {
        const slice = paymentsSnap.docs.slice(i, i + batchSize);
        const batch = db.batch();
        slice.forEach((v) => batch.delete(v.ref));
        await batch.commit();
        paymentsDeleted += slice.length;
      }
    }
  }
  const pollsDeleted = await deleteAllInCollection(db, 'polls');
  return { pollsDeleted, votesDeleted, paymentsDeleted };
}

(async () => {
  try {
    // Safety: require emulator by default
    const usingEmu = !!process.env.FIRESTORE_EMULATOR_HOST;
    if (!usingEmu && process.env.ALLOW_PROD !== '1') {
      console.error('Refusing to run: FIRESTORE_EMULATOR_HOST is not set. Set ALLOW_PROD=1 to override (DANGEROUS).');
      process.exit(2);
    }

    // Default emulator targets if not provided
    if (!process.env.FIRESTORE_EMULATOR_HOST) process.env.FIRESTORE_EMULATOR_HOST = 'localhost:8082';
    if (!process.env.FIREBASE_AUTH_EMULATOR_HOST) process.env.FIREBASE_AUTH_EMULATOR_HOST = 'localhost:9099';
    if (!process.env.GOOGLE_CLOUD_PROJECT) process.env.GOOGLE_CLOUD_PROJECT = 'ideahub-lunch';

    initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
    const db = getFirestore();
    const auth = getAuth();

    const doClear = (process.env.SEED_CLEAR || '1') === '1';

    if (doClear) {
      console.log('Wiping working data on emulator (polls, funds, fund_ledger, audit_logs)...');
      // polls (with votes + payments)
      const { pollsDeleted, votesDeleted, paymentsDeleted } = await clearPollsAndSubcollections(db);
      console.log(`Cleared polls: ${pollsDeleted}, votes: ${votesDeleted}, payments: ${paymentsDeleted}`);

      // Working data collections (leave users/shops/settings intact)
      const workingCols = ['funds', 'fund_ledger', 'audit_logs'];
      for (const col of workingCols) {
        const count = await deleteAllInCollection(db, col);
        if (count) console.log(`Cleared ${count} from ${col}`);
      }

      // Optional: clear ops collection entries but we'll reseed ops/pool
      const opsCleared = await deleteAllInCollection(db, 'ops');
      if (opsCleared) console.log(`Cleared ${opsCleared} from ops`);
    }

    // Always ensure essentials exist (no business data)
    const ownerEmail = (process.env.SEED_OWNER_EMAIL || 'nimnada@ideahub.lk').toLowerCase();
    await db.doc('settings/global').set({
      ownerEmail,
      adequacyPeoplePerPacket: 1.45,
      pollOpenTime: '08:30',
      pollCloseTime: '11:30',
      pollDaysOfWeek: ['1','2','3','4','5'],
      defaultShopId: 'mainShop',
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    await db.doc('shops/mainShop').set({
      name: 'Main Shop',
      isActive: true,
      menu: {},
      sharedDiscountPerPerson: {},
      phoneNumbers: [],
      defaultCategory: null,
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    // Seed ops/pool with zero balance (no pool history/ledger)
    await db.doc('ops/pool').set({
      currentBalance: 0,
      updatedAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    // Seed a minimal users doc for the owner (metadata only)
    // Note: not creating an Auth user or claims here; this just mirrors UI expectations.
    const ownerUid = process.env.SEED_OWNER_UID || 'owner_placeholder_uid';
    await db.collection('users').doc(ownerUid).set({
      email: ownerEmail,
      role: 'admin',
      displayName: 'Owner Admin',
      photoURL: '',
      createdAt: FieldValue.serverTimestamp(),
    }, { merge: true });

    console.log('Essentials ensured: settings/global, shops/mainShop, ops/pool, users/<owner>');
    console.log('Emulator production-like base seed completed (no polls, no funds, no fund_ledger, no audit_logs).');
    process.exit(0);
  } catch (e) {
    console.error('seed-emulator-prod failed:', e);
    process.exit(1);
  }
})();
