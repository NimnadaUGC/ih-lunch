#!/usr/bin/env node
/**
 * Seed essential data to PRODUCTION Firestore
 * 
 * DANGEROUS: This modifies production data!
 * Only run this ONCE on initial deployment
 * 
 * Usage:
 *   GOOGLE_APPLICATION_CREDENTIALS=path/to/key.json node scripts/seed-production.js
 *   
 * Or with default credentials:
 *   firebase login
 *   node scripts/seed-production.js
 */

const { initializeApp } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

function question(query) {
  return new Promise((resolve) => {
    rl.question(query, resolve);
  });
}

(async () => {
  console.log('\n');
  console.log('='.repeat(60));
  console.log('  🚨 PRODUCTION FIRESTORE SEEDING SCRIPT 🚨');
  console.log('='.repeat(60));
  console.log('\n⚠️  WARNING: This will seed data to PRODUCTION Firestore!');
  console.log('📊 Project: ideahub-lunch');
  console.log('🌍 Target: Production Database\n');

  const answer = await question('Type "YES" (all caps) to continue or anything else to abort: ');

  if (answer !== 'YES') {
    console.log('\n❌ Aborted. No changes made.');
    rl.close();
    process.exit(0);
  }

  console.log('\n✅ Confirmed. Proceeding with seeding...\n');

  // Check if GOOGLE_APPLICATION_CREDENTIALS is set
  if (!process.env.GOOGLE_APPLICATION_CREDENTIALS) {
    console.log('⚠️  No service account key found.');
    console.log('📝 Attempting to use Application Default Credentials...\n');
    console.log('💡 If this fails, you need to:');
    console.log('   1. Download service account key from Firebase Console');
    console.log('   2. Set environment variable:');
    console.log('      export GOOGLE_APPLICATION_CREDENTIALS="/path/to/key.json"');
    console.log('   3. Run this script again\n');
  }

  // Initialize Firebase Admin
  try {
    initializeApp({
      projectId: 'ideahub-lunch'
    });
    console.log('🔥 Firebase Admin initialized');
  } catch (error) {
    console.error('❌ Failed to initialize Firebase:', error.message);
    console.log('\n💡 Make sure you are authenticated:');
    console.log('   firebase login');
    rl.close();
    process.exit(1);
  }

  const db = getFirestore();

  try {
    console.log('\n📊 Creating essential collections...\n');

    // 1. Settings
    console.log('1️⃣  Creating settings/global...');
    await db.collection('settings').doc('global').set({
      pollOpenTime: '08:30',
      pollCloseTime: '11:30',
      pollDaysOfWeek: ['1', '2', '3', '4', '5'], // Monday to Friday
      adequacyPeoplePerPacket: 1.45,
      defaultShopId: 'mainShop'
    });
    console.log('   ✅ Settings created');

    // 2. Shop
    console.log('2️⃣  Creating shops/mainShop...');
    await db.collection('shops').doc('mainShop').set({
      name: 'Default Caterer',
      isActive: true,
      defaultCategory: 'Veg',
      menu: {
        'Veg': {
          price: 400,
          enabled: true
        },
        'Non-Veg': {
          price: 500,
          enabled: true
        }
      },
      sharedDiscountPerPerson: {
        'Veg': 50,
        'Non-Veg': 50
      }
    });
    console.log('   ✅ Shop created');

    // 3. Fund Pool
    console.log('3️⃣  Creating ops/pool...');
    await db.collection('ops').doc('pool').set({
      currentBalance: 0
    });
    console.log('   ✅ Fund pool initialized');

    console.log('\n' + '='.repeat(60));
    console.log('🎉 Production seeding complete!');
    console.log('='.repeat(60));
    console.log('\n📋 What was created:');
    console.log('   • settings/global (poll times, days, ratio)');
    console.log('   • shops/mainShop (menu with Veg/Non-Veg)');
    console.log('   • ops/pool (fund balance = 0)');

    console.log('\n🚀 Next steps:');
    console.log('   1. Deploy your web app: npm run build && firebase deploy --only hosting');
    console.log('   2. Sign in with: nimnada@ideahub.lk');
    console.log('   3. Auto-promotion to admin will happen on first login');
    console.log('   4. Start using the app!');

    console.log('\n💡 To add more shops or modify settings:');
    console.log('   • Use Firebase Console: https://console.firebase.google.com');
    console.log('   • Navigate to Firestore Database');
    console.log('   • Edit collections: settings, shops, ops\n');

  } catch (error) {
    console.error('\n❌ Error during seeding:', error.message);
    console.error('   Stack trace:', error.stack);
    rl.close();
    process.exit(1);
  } finally {
    rl.close();
    process.exit(0);
  }
})();
