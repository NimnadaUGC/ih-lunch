# 🚀 Production Deployment Guide - IH-FOODY

**Target Domain:** `ihfoods.ideahub.csbodima.lk`  
**Date:** October 14, 2025  
**Project:** IdeaHub Lunch PWA

---

## 📋 Table of Contents

1. [Prerequisites](#prerequisites)
2. [Firebase Production Setup](#firebase-production-setup)
3. [Database Initialization](#database-initialization)
4. [Build & Deploy](#build--deploy)
5. [Domain Configuration](#domain-configuration)
6. [Post-Deployment Testing](#post-deployment-testing)
7. [Troubleshooting](#troubleshooting)

---

## ✅ Prerequisites

### **Tools Required:**
- [ ] Node.js v20+
- [ ] Firebase CLI: `npm install -g firebase-tools`
- [ ] Git
- [ ] Access to Firebase Console
- [ ] cPanel access (for custom domain)

### **Accounts Required:**
- [ ] Firebase/Google Cloud account
- [ ] cPanel hosting account
- [ ] Domain DNS access

---

## 🔥 PHASE 1: Firebase Production Setup

### **Step 1.1: Login to Firebase**

```bash
firebase login
```

This opens browser for Google authentication.

---

### **Step 1.2: Verify Firebase Project**

```bash
firebase projects:list
```

Look for: `ideahub-lunch` (or your project ID)

```bash
firebase use ideahub-lunch
```

---

### **Step 1.3: Enable Required Firebase Services**

Go to: https://console.firebase.google.com/project/ideahub-lunch

#### **Enable Authentication:**
1. Go to **Authentication** → **Sign-in method**
2. Enable **Google** provider
3. Add authorized domains:
   - `ideahub-lunch.web.app` (Firebase default)
   - `ideahub-lunch.firebaseapp.com`
   - `ihfoods.ideahub.csbodima.lk` (your custom domain)

#### **Enable Firestore:**
1. Go to **Firestore Database**
2. Click **Create database**
3. Choose **Production mode**
4. Select region: **asia-south1** (Mumbai) or closest

#### **Enable Cloud Functions:**
1. Go to **Functions**
2. Ensure enabled (no action needed if already set up)

#### **Enable Cloud Messaging (FCM):**
1. Go to **Project Settings** → **Cloud Messaging**
2. Under **Web Push certificates**, note your VAPID key
3. (Already in your `.env.example`)

---

### **Step 1.4: Deploy Firestore Security Rules**

```bash
firebase deploy --only firestore:rules
```

This uploads `firestore.rules` to production.

---

### **Step 1.5: Deploy Cloud Functions**

```bash
# Build functions
cd functions
npm install
npm run build
cd ..

# Deploy
firebase deploy --only functions
```

**Expected output:**
```
✔  functions[finalizeDay]: Successful create operation.
✔  functions[openPollForToday]: Successful create operation.
✔  functions[closePoll]: Successful create operation.
...
```

---

## 📊 PHASE 2: Database Initialization

### **Step 2.1: Create Production Environment File**

Create `apps/web/.env.production`:

```bash
# Copy from .env.example
cp apps/web/.env.example apps/web/.env.production
```

Edit `apps/web/.env.production`:

```env
# Firebase Production Configuration
VITE_FIREBASE_API_KEY=AIzaSyAmOVFGZTNKV-hTQqwJjplCaTnz1R53O84
VITE_FIREBASE_AUTH_DOMAIN=ideahub-lunch.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=ideahub-lunch
VITE_FIREBASE_STORAGE_BUCKET=ideahub-lunch.firebasestorage.app
VITE_FIREBASE_MESSAGING_SENDER_ID=663374769511
VITE_FIREBASE_APP_ID=1:663374769511:web:5b8b2ac6e08dcb88a4d3c2
VITE_FIREBASE_VAPID_KEY=BDX16BKN71Iub64bV5-NCxpvPMJ9B0EI7jaPlEOAhkVbbSv39NSq-kUm8x-D4K7Uj1DKUp6BlAKV7LRQV41HOkU
VITE_FIREBASE_FUNCTIONS_REGION=us-central1
VITE_OWNER_EMAIL=nimnada@ideahub.lk

# Remove all emulator settings (DO NOT include these in production)
# VITE_FIREBASE_EMULATORS=1
# VITE_USE_AUTH_EMULATOR=1
```

⚠️ **Important:** Do NOT commit this file! It's in `.gitignore`.

---

### **Step 2.2: Initialize Firestore with Essential Data**

You have two options:

#### **Option A: Manual via Firebase Console (Recommended for First Time)**

Go to: https://console.firebase.google.com/project/ideahub-lunch/firestore

**Create Collection: `settings`**

Document ID: `global`
```json
{
  "pollOpenTime": "08:30",
  "pollCloseTime": "11:30",
  "pollDaysOfWeek": ["1", "2", "3", "4", "5"],
  "adequacyPeoplePerPacket": 1.45,
  "defaultShopId": "mainShop"
}
```

**Create Collection: `shops`**

Document ID: `mainShop`
```json
{
  "name": "Default Caterer",
  "isActive": true,
  "defaultCategory": "Veg",
  "menu": {
    "Veg": {
      "price": 400,
      "enabled": true
    },
    "Non-Veg": {
      "price": 500,
      "enabled": true
    }
  },
  "sharedDiscountPerPerson": {
    "Veg": 50,
    "Non-Veg": 50
  }
}
```

**Create Collection: `ops`**

Document ID: `pool`
```json
{
  "currentBalance": 0
}
```

---

#### **Option B: Automated Script (Advanced)**

Create a production seed script:

```bash
# Create production seed script
cat > scripts/seed-production.js << 'EOF'
#!/usr/bin/env node
/**
 * Seed essential data to production Firestore
 * DANGEROUS: This modifies production data
 * Use with caution!
 */

const { initializeApp, cert } = require('firebase-admin/app');
const { getFirestore } = require('firebase-admin/firestore');
const readline = require('readline');

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

async function confirm(question) {
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      resolve(answer.toLowerCase() === 'yes');
    });
  });
}

(async () => {
  console.log('⚠️  WARNING: This will seed data to PRODUCTION Firestore!');
  console.log('Project: ideahub-lunch');
  
  const confirmed = await confirm('\nType "yes" to continue: ');
  
  if (!confirmed) {
    console.log('Aborted.');
    process.exit(0);
  }

  // Initialize with default credentials
  initializeApp({
    projectId: 'ideahub-lunch'
  });

  const db = getFirestore();

  try {
    console.log('\n📊 Creating essential collections...\n');

    // Settings
    await db.collection('settings').doc('global').set({
      pollOpenTime: '08:30',
      pollCloseTime: '11:30',
      pollDaysOfWeek: ['1', '2', '3', '4', '5'], // Mon-Fri
      adequacyPeoplePerPacket: 1.45,
      defaultShopId: 'mainShop'
    });
    console.log('✅ Settings created');

    // Shop
    await db.collection('shops').doc('mainShop').set({
      name: 'Default Caterer',
      isActive: true,
      defaultCategory: 'Veg',
      menu: {
        'Veg': { price: 400, enabled: true },
        'Non-Veg': { price: 500, enabled: true }
      },
      sharedDiscountPerPerson: {
        'Veg': 50,
        'Non-Veg': 50
      }
    });
    console.log('✅ Shop created');

    // Fund pool
    await db.collection('ops').doc('pool').set({
      currentBalance: 0
    });
    console.log('✅ Fund pool initialized');

    console.log('\n🎉 Production seeding complete!');
    console.log('\nNext steps:');
    console.log('1. Sign in with nimnada@ideahub.lk');
    console.log('2. The ensureOwnerAdmin function will auto-promote to admin');
    console.log('3. Start using the app!');

  } catch (error) {
    console.error('❌ Error:', error.message);
    process.exit(1);
  } finally {
    rl.close();
    process.exit(0);
  }
})();
EOF

chmod +x scripts/seed-production.js
```

**Run it (CAREFULLY!):**

```bash
# Ensure you're authenticated
firebase login

# Set project
firebase use ideahub-lunch

# Run seed script
GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account-key.json \
  node scripts/seed-production.js
```

---

### **Step 2.3: Verify Admin Auto-Promotion**

The app has an `ensureOwnerAdmin` function that automatically promotes `nimnada@ideahub.lk` to admin on first login.

Check `apps/web/src/components/AuthGate.tsx` line ~145:

```tsx
// Ensure owner admin claim if signed in as designated email
useEffect(()=> {
  if (!user?.email) return;
  if (user.email.toLowerCase() !== 'nimnada@ideahub.lk') return;
  // ... auto-promotes to admin
}, [user?.uid, refreshRole]);
```

✅ **No manual action needed** - it happens automatically!

---

## 🏗️ PHASE 3: Build for Production

### **Step 3.1: Clean Build**

```bash
# From project root
cd /Users/nimnada_nk/Internship/IdeaHub/Website/IH-FOODY

# Clean previous builds
rm -rf apps/web/dist

# Install dependencies (if not done)
cd apps/web
npm install
cd ../..
```

---

### **Step 3.2: Build Web App**

```bash
cd apps/web
npm run build
```

**Expected output:**
```
✓ built in 15s
dist/index.html                   x.xx kB
dist/assets/index-xxxxx.js        xxx kB
dist/assets/index-xxxxx.css       xx kB
```

Build output is in: `apps/web/dist/`

---

### **Step 3.3: Test Build Locally**

```bash
# Preview production build
npm run preview
```

Open: http://localhost:4173

**Test:**
- [ ] Sign in works
- [ ] No console errors
- [ ] Firebase connects (not emulator)
- [ ] No "emulator mode" warnings

---

## 🚀 PHASE 4: Deploy to Firebase Hosting

### **Step 4.1: Deploy Hosting**

```bash
# From project root
firebase deploy --only hosting
```

**Output:**
```
✔  Deploy complete!

Project Console: https://console.firebase.google.com/project/ideahub-lunch/overview
Hosting URL: https://ideahub-lunch.web.app
```

---

### **Step 4.2: Test Firebase Hosting**

Visit: https://ideahub-lunch.web.app

**Checklist:**
- [ ] Site loads
- [ ] Sign in with Google works
- [ ] `nimnada@ideahub.lk` promoted to admin
- [ ] Can create polls
- [ ] No console errors

---

## 🌐 PHASE 5: Custom Domain Configuration

### **Option A: Firebase Hosting Custom Domain (Recommended)**

#### **Step 5A.1: Add Custom Domain in Firebase**

1. Go to: https://console.firebase.google.com/project/ideahub-lunch/hosting
2. Click **Add custom domain**
3. Enter: `ihfoods.ideahub.csbodima.lk`
4. Click **Continue**

Firebase will provide DNS records:

```
Type: A
Name: ihfoods.ideahub.csbodima
Value: 151.101.1.195, 151.101.65.195
```

```
Type: TXT
Name: ihfoods.ideahub.csbodima
Value: firebase=ideahub-lunch-xxxxx
```

---

#### **Step 5A.2: Configure DNS in cPanel**

1. Login to cPanel
2. Go to **Zone Editor** or **DNS Zone Editor**
3. Find domain: `ideahub.csbodima.lk`
4. Add records:

**A Record:**
- Type: `A`
- Name: `ihfoods` (or `ihfoods.ideahub.csbodima` depending on cPanel)
- Value: `151.101.1.195`
- TTL: `14400` (4 hours)

**A Record (backup):**
- Type: `A`
- Name: `ihfoods`
- Value: `151.101.65.195`
- TTL: `14400`

**TXT Record (verification):**
- Type: `TXT`
- Name: `ihfoods`
- Value: `firebase=ideahub-lunch-xxxxx` (copy from Firebase)
- TTL: `14400`

---

#### **Step 5A.3: Wait for DNS Propagation**

```bash
# Check DNS propagation
nslookup ihfoods.ideahub.csbodima.lk

# Or use online tool
# https://dnschecker.org
```

⏱️ **Time:** 15 minutes to 24 hours

---

#### **Step 5A.4: Complete Domain Setup in Firebase**

1. Return to Firebase Console → Hosting
2. Click **Verify** next to your domain
3. Wait for SSL certificate provisioning (~15 mins)
4. ✅ Done! Your app is live at: `https://ihfoods.ideahub.csbodima.lk`

---

### **Option B: cPanel Static Hosting (Alternative)**

⚠️ **Limitations:**
- Static files only (no server-side functions)
- Manual SSL setup required
- Firebase Functions work via external URLs

#### **Step 5B.1: Upload Build to cPanel**

1. **Build the app:**
   ```bash
   cd apps/web
   npm run build
   ```

2. **Create ZIP of build:**
   ```bash
   cd dist
   zip -r ih-foody-build.zip *
   ```

3. **Upload to cPanel:**
   - Login to cPanel
   - Go to **File Manager**
   - Navigate to `public_html/ihfoods` (or subdomain root)
   - Upload `ih-foody-build.zip`
   - Extract files

4. **File structure should be:**
   ```
   public_html/ihfoods/
   ├── index.html
   ├── manifest.json
   ├── offline.html
   ├── sw.js
   ├── assets/
   │   ├── index-xxxxx.js
   │   └── index-xxxxx.css
   └── icons/
   ```

---

#### **Step 5B.2: Configure .htaccess**

Create `public_html/ihfoods/.htaccess`:

```apache
# Enable HTTPS
RewriteEngine On
RewriteCond %{HTTPS} off
RewriteRule ^(.*)$ https://%{HTTP_HOST}%{REQUEST_URI} [L,R=301]

# SPA Routing - Redirect all to index.html
RewriteCond %{REQUEST_FILENAME} !-f
RewriteCond %{REQUEST_FILENAME} !-d
RewriteRule . /index.html [L]

# CORS Headers for Firebase
<IfModule mod_headers.c>
  Header set Access-Control-Allow-Origin "*"
  Header set Access-Control-Allow-Methods "GET, POST, OPTIONS"
  Header set Access-Control-Allow-Headers "Content-Type, Authorization"
</IfModule>

# Cache Control
<IfModule mod_expires.c>
  ExpiresActive On
  ExpiresByType text/html "access plus 0 seconds"
  ExpiresByType application/javascript "access plus 1 year"
  ExpiresByType text/css "access plus 1 year"
  ExpiresByType image/x-icon "access plus 1 year"
  ExpiresByType image/png "access plus 1 year"
  ExpiresByType image/jpg "access plus 1 year"
</IfModule>

# Gzip Compression
<IfModule mod_deflate.c>
  AddOutputFilterByType DEFLATE text/plain
  AddOutputFilterByType DEFLATE text/html
  AddOutputFilterByType DEFLATE text/xml
  AddOutputFilterByType DEFLATE text/css
  AddOutputFilterByType DEFLATE application/xml
  AddOutputFilterByType DEFLATE application/xhtml+xml
  AddOutputFilterByType DEFLATE application/rss+xml
  AddOutputFilterByType DEFLATE application/javascript
  AddOutputFilterByType DEFLATE application/x-javascript
</IfModule>
```

---

#### **Step 5B.3: Setup SSL Certificate**

1. Go to cPanel → **SSL/TLS Status**
2. Find: `ihfoods.ideahub.csbodima.lk`
3. Click **Run AutoSSL**
4. Wait for Let's Encrypt certificate

---

#### **Step 5B.4: Test cPanel Deployment**

Visit: `https://ihfoods.ideahub.csbodima.lk`

**Checklist:**
- [ ] HTTPS works
- [ ] App loads
- [ ] No mixed content warnings
- [ ] Firebase authentication works
- [ ] Cloud Functions work (external URLs)

---

## ✅ PHASE 6: Post-Deployment Verification

### **Step 6.1: Test All Features**

**Authentication:**
- [ ] Sign in with `nimnada@ideahub.lk`
- [ ] Verify admin role appears
- [ ] Sign out works

**Poll Management:**
- [ ] Open today's poll (admin)
- [ ] Submit a vote
- [ ] Close poll
- [ ] View results

**Manager Features:**
- [ ] Change shop
- [ ] Change default category
- [ ] Mark payments
- [ ] Finalize payments

**Timeline:**
- [ ] View poll timeline
- [ ] Check activity stream

**Ledger:**
- [ ] View fund balance
- [ ] Create withdrawal (if needed)

---

### **Step 6.2: Configure Cloud Scheduler (Auto-Open/Close Polls)**

1. Go to: https://console.cloud.google.com/cloudscheduler?project=ideahub-lunch

2. **Create Job: Open Poll**
   - Name: `openPollDaily`
   - Frequency: `30 8 * * 1-5` (8:30 AM, Mon-Fri, Sri Lanka time)
   - Timezone: `Asia/Colombo`
   - Target: HTTP
   - URL: `https://us-central1-ideahub-lunch.cloudfunctions.net/openPollForToday`
   - HTTP Method: `POST`
   - Add header: `x-cron-secret: YOUR_CRON_SECRET`

3. **Create Job: Close Poll**
   - Name: `closePollDaily`
   - Frequency: `30 11 * * 1-5` (11:30 AM, Mon-Fri)
   - Timezone: `Asia/Colombo`
   - Target: HTTP
   - URL: `https://us-central1-ideahub-lunch.cloudfunctions.net/closePoll`
   - HTTP Method: `POST`
   - Add header: `x-cron-secret: YOUR_CRON_SECRET`

---

### **Step 6.3: Add More Users (Optional)**

1. Share app URL: `https://ihfoods.ideahub.csbodima.lk`
2. Users sign in with `@ideahub.lk` Google accounts
3. Promote to manager/admin via:
   - Admin panel → Users
   - Or Firebase Console → Firestore → `users` collection
   - Set `role: 'manager'` or `role: 'admin'`

---

## 🎯 PHASE 7: Monitoring & Maintenance

### **Step 7.1: Enable Firebase Analytics**

1. Go to: https://console.firebase.google.com/project/ideahub-lunch/analytics
2. Click **Enable Google Analytics**
3. Create or link account

**Track:**
- Daily active users
- Poll participation rate
- Payment completion rate

---

### **Step 7.2: Monitor Cloud Functions**

```bash
# View function logs
firebase functions:log

# Or in Console:
# https://console.firebase.google.com/project/ideahub-lunch/functions
```

---

### **Step 7.3: Backup Firestore Data**

```bash
# Export Firestore data (for backup)
gcloud firestore export gs://ideahub-lunch-backups/$(date +%Y%m%d)
```

Or use:
- Firebase Console → Firestore → Import/Export

---

## 🐛 Troubleshooting

### **Issue: "Auth domain not authorized"**

**Solution:**
1. Go to Firebase Console → Authentication → Settings
2. Add `ihfoods.ideahub.csbodima.lk` to authorized domains

---

### **Issue: "Functions not working"**

**Check:**
```bash
# View function logs
firebase functions:log --only openPollForToday

# Test function manually
curl -X POST \
  https://us-central1-ideahub-lunch.cloudfunctions.net/openPollForToday \
  -H "x-cron-secret: YOUR_SECRET"
```

---

### **Issue: "SSL certificate not working"**

**Solution:**
- Wait 15-30 minutes for provisioning
- Check DNS propagation: `nslookup ihfoods.ideahub.csbodima.lk`
- Verify Firebase domain ownership

---

### **Issue: "App loads but features don't work"**

**Check:**
1. Browser console for errors
2. Ensure `.env.production` has correct Firebase config
3. Verify no emulator variables in production build
4. Check Firestore rules are deployed

---

## 📝 Quick Reference Commands

```bash
# Deploy everything
firebase deploy

# Deploy hosting only
firebase deploy --only hosting

# Deploy functions only
firebase deploy --only functions

# Deploy rules only
firebase deploy --only firestore:rules

# View logs
firebase functions:log

# Test locally
cd apps/web && npm run preview
```

---

## 🎉 Success Checklist

- [ ] Firebase project configured
- [ ] Firestore initialized with settings/shops/ops
- [ ] Security rules deployed
- [ ] Cloud Functions deployed
- [ ] Web app built successfully
- [ ] Deployed to Firebase Hosting
- [ ] Custom domain configured
- [ ] SSL certificate active
- [ ] `nimnada@ideahub.lk` can sign in
- [ ] Admin role auto-assigned
- [ ] Polls can be created
- [ ] Payments can be managed
- [ ] Cloud Scheduler jobs created
- [ ] Monitoring enabled

---

## 🚀 You're Live!

**Your production URLs:**
- Firebase: `https://ideahub-lunch.web.app`
- Custom: `https://ihfoods.ideahub.csbodima.lk`

**Firebase Console:** https://console.firebase.google.com/project/ideahub-lunch

---

**Need help?** Refer to:
- [Firebase Hosting Docs](https://firebase.google.com/docs/hosting)
- [Firestore Docs](https://firebase.google.com/docs/firestore)
- [Cloud Functions Docs](https://firebase.google.com/docs/functions)

**Congratulations on your deployment!** 🎊
