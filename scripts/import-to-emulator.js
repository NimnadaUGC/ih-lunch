#!/usr/bin/env node
/**
 * Import exported JSON into the Firestore emulator.
 */
const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const fs = require('fs');
const path = require('path');

(async () => {
  try {
    process.env.FIRESTORE_EMULATOR_HOST = process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8082';
    // Ensure Admin SDK has a projectId when talking to emulators
    if (!process.env.GOOGLE_CLOUD_PROJECT) {
      process.env.GOOGLE_CLOUD_PROJECT = 'ideahub-lunch';
    }
    initializeApp({ projectId: process.env.GOOGLE_CLOUD_PROJECT });
    const db = getFirestore();

    const inDir = path.resolve('.emulator-data/export');
    const readArray = (file) => JSON.parse(fs.readFileSync(path.join(inDir, file), 'utf-8'));

    // Helper to clear collections for a clean replace
    const deleteAllInCollection = async (col) => {
      const snap = await db.collection(col).get();
      if (snap.empty) return;
      const batchSize = 400;
      for (let i = 0; i < snap.docs.length; i += batchSize) {
        const slice = snap.docs.slice(i, i + batchSize);
        const batch = db.batch();
        slice.forEach(d => batch.delete(d.ref));
        await batch.commit();
      }
      console.log(`Cleared ${snap.size} docs from ${col}`);
    };

    const writeBatchArray = async (col, arr) => {
      const batchSize = 400;
      for (let i = 0; i < arr.length; i += batchSize) {
        const slice = arr.slice(i, i + batchSize);
        const batch = db.batch();
        slice.forEach(({ id, data }) => batch.set(db.collection(col).doc(id), data));
        await batch.commit();
      }
    };

    const importIfExists = async (col, file) => {
      const p = path.join(inDir, file);
      if (!fs.existsSync(p)) return;
      const arr = readArray(file);
      await writeBatchArray(col, arr);
      console.log(`Imported ${arr.length} into ${col}`);
    };

    // Wipe top-level collections we manage, then import fresh
    const toClear = ['settings','shops','funds','fund_ledger','users','audit_logs'];
    for (const col of toClear) {
      await deleteAllInCollection(col);
    }
    // Special-case: clear polls and their subcollection 'votes'
    const pollsSnap = await db.collection('polls').get();
    if (!pollsSnap.empty) {
      for (const pollDoc of pollsSnap.docs) {
        const votesSnap = await pollDoc.ref.collection('votes').get();
        if (!votesSnap.empty) {
          const batchSize = 400;
          for (let i = 0; i < votesSnap.docs.length; i += batchSize) {
            const slice = votesSnap.docs.slice(i, i + batchSize);
            const batch = db.batch();
            slice.forEach(v => batch.delete(v.ref));
            await batch.commit();
          }
        }
      }
      await deleteAllInCollection('polls');
    }

    await importIfExists('settings', 'settings.json');
    await importIfExists('shops', 'shops.json');
    await importIfExists('funds', 'funds.json');
  await importIfExists('fund_ledger', 'fund_ledger.json');
  await importIfExists('users', 'users.json');
    await importIfExists('audit_logs', 'audit_logs.json');
    await importIfExists('polls', 'polls.json');
    const votesPath = path.join(inDir, 'poll_votes.json');
    if (fs.existsSync(votesPath)) {
      const pollVotes = JSON.parse(fs.readFileSync(votesPath, 'utf-8'));
      for (const entry of pollVotes) {
        const { pollId, votes } = entry;
        if (!pollId || !Array.isArray(votes)) continue;
        const batchSize = 400;
        for (let i = 0; i < votes.length; i += batchSize) {
          const slice = votes.slice(i, i + batchSize);
          const batch = db.batch();
          slice.forEach(({ id, data }) => batch.set(db.collection('polls').doc(pollId).collection('votes').doc(id), data));
          await batch.commit();
        }
        console.log(`Imported ${votes.length} votes into polls/${pollId}/votes`);
      }
    }

    console.log('Import complete.');
  } catch (e) {
    console.error('Import failed:', e);
    process.exit(1);
  }
})();
