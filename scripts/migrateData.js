#!/usr/bin/env node
/**
 * Directly migrate data from LIVE Firestore to the local Firestore Emulator.
 *
 * Usage (recommended):
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/sa.json \
 *   node scripts/migrateData.js \
 *     --project ideahub-lunch \
 *     --emuHost localhost:8082 \
 *     --collections settings,shops,funds,fund_ledger,users,audit_logs,polls \
 *     --wipe
 *
 * Options:
 *   --key <path>           Path to service account JSON (alternative to GOOGLE_APPLICATION_CREDENTIALS)
 *   --project <id>         Project ID for the live Firestore (default: ideahub-lunch)
 *   --emuHost <host:port>  Firestore emulator host:port (default: localhost:8082)
 *   --collections <csv>    Comma-separated top-level collections to migrate
 *   --wipe                 Clear target collections in emulator before migration
 */

const admin = require('firebase-admin');

function parseArgs() {
  const args = process.argv.slice(2);
  const out = { project: 'ideahub-lunch', emuHost: 'localhost:8082', wipe: false, key: undefined, collections: undefined };
  for (let i = 0; i < args.length; i++) {
    const a = args[i];
    if (a === '--project') out.project = args[++i];
    else if (a === '--emuHost') out.emuHost = args[++i];
    else if (a === '--wipe') out.wipe = true;
    else if (a === '--key') out.key = args[++i];
    else if (a === '--collections') out.collections = args[++i];
  }
  return out;
}

async function initApps({ project, key, emuHost }) {
  // Live app (reads from production)
  const liveCred = key ? admin.credential.cert(require(require('path').resolve(key))) : admin.credential.applicationDefault();
  const liveApp = admin.initializeApp({ credential: liveCred, projectId: project }, 'live');
  const liveDb = admin.firestore(liveApp);

  // Emulator app (writes to local)
  process.env.FIRESTORE_EMULATOR_HOST = emuHost || process.env.FIRESTORE_EMULATOR_HOST || 'localhost:8082';
  const emuApp = admin.initializeApp({ projectId: project }, 'emu');
  const localDb = admin.firestore(emuApp);

  return { liveDb, localDb };
}

async function deleteAllInCollection(db, col) {
  const snap = await db.collection(col).get();
  if (snap.empty) return 0;
  let deleted = 0;
  const batchSize = 400;
  for (let i = 0; i < snap.docs.length; i += batchSize) {
    const slice = snap.docs.slice(i, i + batchSize);
    const batch = db.batch();
    slice.forEach(d => batch.delete(d.ref));
    await batch.commit();
    deleted += slice.length;
  }
  return deleted;
}

async function migrateSimpleCollection(liveDb, localDb, collectionPath) {
  const snap = await liveDb.collection(collectionPath).get();
  const total = snap.size;
  const batchSize = 400;
  let written = 0;
  for (let i = 0; i < snap.docs.length; i += batchSize) {
    const slice = snap.docs.slice(i, i + batchSize);
    const batch = localDb.batch();
    slice.forEach(doc => {
      batch.set(localDb.collection(collectionPath).doc(doc.id), doc.data());
    });
    await batch.commit();
    written += slice.length;
  }
  console.log(`Migrated ${written}/${total} docs: ${collectionPath}`);
}

async function migratePollsWithVotes(liveDb, localDb) {
  const pollsSnap = await liveDb.collection('polls').get();
  const totalPolls = pollsSnap.size;
  let migratedPolls = 0, migratedVotes = 0;

  // Write polls in batches
  const batchSize = 400;
  for (let i = 0; i < pollsSnap.docs.length; i += batchSize) {
    const slice = pollsSnap.docs.slice(i, i + batchSize);
    const batch = localDb.batch();
    slice.forEach(doc => batch.set(localDb.collection('polls').doc(doc.id), doc.data()));
    await batch.commit();
  }
  migratedPolls = totalPolls;
  console.log(`Migrated ${migratedPolls}/${totalPolls} docs: polls`);

  // Now subcollections votes
  for (const pollDoc of pollsSnap.docs) {
    const votesSnap = await pollDoc.ref.collection('votes').get();
    const batchSize = 400;
    for (let i = 0; i < votesSnap.docs.length; i += batchSize) {
      const slice = votesSnap.docs.slice(i, i + batchSize);
      const batch = localDb.batch();
      slice.forEach(v => batch.set(localDb.collection('polls').doc(pollDoc.id).collection('votes').doc(v.id), v.data()));
      await batch.commit();
      migratedVotes += slice.length;
    }
    if (votesSnap.size) {
      console.log(`  votes for poll ${pollDoc.id}: ${votesSnap.size}`);
    }
  }
  console.log(`Migrated votes: ${migratedVotes}`);
}

(async () => {
  try {
    const { project, emuHost, key, wipe, collections } = parseArgs();
    if (!key && !process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      console.error('Provide --key /path/to/key.json or set GOOGLE_APPLICATION_CREDENTIALS to a service account JSON.');
      process.exit(2);
    }
    const { liveDb, localDb } = await initApps({ project, key, emuHost });

    // Determine collections to migrate
    const defaultCols = ['settings','shops','funds','fund_ledger','users','audit_logs','polls'];
    const colList = (collections ? collections.split(',') : defaultCols).map(s => s.trim()).filter(Boolean);

    if (wipe) {
      console.log('Wiping target collections on emulator...');
      // Clear simple collections; handle polls + votes specially
      for (const col of colList) {
        if (col === 'polls') continue; // defer
        const deleted = await deleteAllInCollection(localDb, col);
        if (deleted) console.log(`Cleared ${deleted} from ${col}`);
      }
      // Clear polls + votes
      const pollsSnap = await localDb.collection('polls').get();
      if (!pollsSnap.empty) {
        for (const d of pollsSnap.docs) {
          const votesSnap = await d.ref.collection('votes').get();
          if (!votesSnap.empty) {
            const batchSize = 400;
            for (let i = 0; i < votesSnap.docs.length; i += batchSize) {
              const slice = votesSnap.docs.slice(i, i + batchSize);
              const batch = localDb.batch();
              slice.forEach(v => batch.delete(v.ref));
              await batch.commit();
            }
          }
        }
        await deleteAllInCollection(localDb, 'polls');
        console.log('Cleared polls and votes');
      }
    }

    // Migrate collections
    for (const col of colList) {
      if (col === 'polls') await migratePollsWithVotes(liveDb, localDb);
      else await migrateSimpleCollection(liveDb, localDb, col);
    }

    console.log('Migration complete. Verify in Emulator UI: http://127.0.0.1:4000/firestore');
    process.exit(0);
  } catch (e) {
    console.error('Migration failed:', e);
    process.exit(1);
  }
})();
