#!/usr/bin/env node
/**
 * Export selected collections from production Firestore.
 * Requires GOOGLE_APPLICATION_CREDENTIALS and FIREBASE_PROJECT env vars.
 */
const { initializeApp, applicationDefault } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

(async () => {
  try {
    const projectId = process.env.FIREBASE_PROJECT || process.env.GCLOUD_PROJECT;
    if (!projectId) throw new Error('Set FIREBASE_PROJECT or GCLOUD_PROJECT');
    initializeApp({ credential: applicationDefault(), projectId });
    const db = getFirestore();

    const outDir = path.resolve('.emulator-data/export');
    fs.mkdirSync(outDir, { recursive: true });

    async function dumpCollection(col, file) {
      const snap = await db.collection(col).get();
      const data = [];
      snap.forEach(doc => data.push({ id: doc.id, data: doc.data() }));
      fs.writeFileSync(path.join(outDir, file), JSON.stringify(data, null, 2));
      console.log(`Exported ${data.length} docs from ${col}`);
    }

  await dumpCollection('settings', 'settings.json');
    await dumpCollection('shops', 'shops.json');
  await dumpCollection('funds', 'funds.json');
    await dumpCollection('fund_ledger', 'fund_ledger.json');
  await dumpCollection('users', 'users.json');
  await dumpCollection('audit_logs', 'audit_logs.json');
    // Export polls and their votes subcollections
    const pollsSnap = await getFirestore().collection('polls').get();
    const polls = [];
    const pollVotes = [];
    for (const doc of pollsSnap.docs) {
      polls.push({ id: doc.id, data: doc.data() });
      const votesSnap = await doc.ref.collection('votes').get();
      const votes = [];
      votesSnap.forEach(v => votes.push({ id: v.id, data: v.data() }));
      pollVotes.push({ pollId: doc.id, votes });
    }
    fs.writeFileSync(path.join(outDir, 'polls.json'), JSON.stringify(polls, null, 2));
    fs.writeFileSync(path.join(outDir, 'poll_votes.json'), JSON.stringify(pollVotes, null, 2));

    console.log('Export complete to', outDir);
  } catch (e) {
    console.error('Export failed:', e);
    process.exit(1);
  }
})();
