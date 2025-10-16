# Local & Production Setup Guide

_Last updated: 2025-09-10_

This guide walks through (A) Local development environment, (B) Emulator testing workflow, and (C) Production deployment with Firebase. It includes every required Firebase console action, code/config changes, and recommended validation steps.

---
## A. Local Development Setup

### 1. Prerequisites
- Node.js 18+ (verify with `node -v`).
- npm 9+ (bundled with Node 18).
- Firebase CLI: `npm i -g firebase-tools` then `firebase --version`.
- A Google account under the `@ideahub.lk` domain.

### 2. Clone & Install
```
git clone <repo-url>
cd IH-FOODY
cd apps/web && npm install
cd ../../functions && npm install
```

### 3. Create Frontend Environment File
In `apps/web/.env.local` (never commit) add:
```
VITE_FIREBASE_API_KEY=YOUR_KEY
VITE_FIREBASE_AUTH_DOMAIN=YOUR_PROJECT.firebaseapp.com
VITE_FIREBASE_PROJECT_ID=YOUR_PROJECT
VITE_FIREBASE_STORAGE_BUCKET=YOUR_PROJECT.appspot.com
VITE_FIREBASE_MESSAGING_SENDER_ID=XXXXXXXXXXXX
VITE_FIREBASE_APP_ID=1:XXXXXXXXXXXX:web:XXXXXXXXXXXXXX
VITE_FIREBASE_VAPID_KEY=YOUR_WEB_PUSH_CERT_PUBLIC_KEY
```
Obtain these from Firebase Console → Project Settings → General (web app) and Cloud Messaging (VAPID key).

### 4. Initialize Firebase Project Locally (One-Time)
```
firebase login
firebase use <your-project-id>
```
(If not initialized, `firebase init` and select: Firestore, Functions, Hosting.)

### 5. Seed Firestore Core Documents
Use Firebase Console (or emulator) to create:
- Document: `settings/global`
```json
{
  "pollCloseTime": "11:30",
  "adequacyPeoplePerPacket": 1.45,
  "defaultShopId": "<yourShopId>"
}
```
- Document: `shops/<yourShopId>`
```json
{
  "name": "Sample Caterer",
  "isActive": true,
  "menu": { "chicken": { "price": 500, "enabled": true } },
  "sharedDiscountPerPerson": { "chicken": 50 }
}
```

### 6. Run Web App
```
cd apps/web
npm run dev
```
Open http://localhost:5173 (default Vite port). Sign in using an `@ideahub.lk` account.

### 7. (Optional) Use Emulators (Recommended for Tests)
Add (if not auto‑generated) an `emulators` block in `firebase.json` (not yet present). Example:
```jsonc
{
  "emulators": {
    "auth": { "port": 9099 },
    "firestore": { "port": 8080 },
    "functions": { "port": 5001 },
    "hosting": { "port": 5000 },
    "ui": { "enabled": true }
  }
}
```
Then run:
```
firebase emulators:start
```
Adjust frontend to connect to emulators (add conditional in `firebase.ts` if desired).

### 8. Create a Poll Manually (Local Testing)
Create document in `polls` collection:
```json
{
  "date": "YYYY-MM-DD",  // today
  "state": "open",
  "openAt": 1690000000000,
  "closeAt": 1690003600000, // future timestamp
  "shopId": "<yourShopId>",
  "adequacyPeoplePerPacket": 1.45,
  "counts": {"brought":0, "shared":0, "single":0},
  "calc": {}
}
```
Votes will appear in subcollection `polls/<pollId>/votes`.

### 9. Assign Roles for Testing
Use Cloud Functions shell or deployed callable (needs admin user):
```
firebase functions:shell
setUserRole({ uid: 'TARGET_UID', newRole: 'manager' })
```
Then refresh token in UI (refresh link).

### 10. Simulate Closing Soon & Close
Manually update `state` to `closing_soon` or call scheduled HTTP functions once deployed. For pure local emulator, just edit doc states.

### 11. Finalize Day
Call `finalizeDay` via Functions shell:
```
finalizeDay({ pollId: '<pollId>' })
```
Check `funds/<date>` and `fund_ledger` entries.

### 12. Local Notification Testing
Web push FCM only works with actual Firebase project & HTTPS (or localhost). Ensure notifications permission granted; verify token stored in `users/<uid>.fcmTokens`.

----------------------------------------------------------------------------
## B. Preparing for Production Deployment

### 1. Verify Required Firebase Services
In Firebase Console & GCP:
- Authentication (Google enabled)
- Firestore (in production mode)
- Cloud Functions
- Cloud Messaging (Web Push cert generated)
- Cloud Scheduler (enable in GCP APIs & Services) for cron HTTP calls
- Secret Manager (for `CRON_SECRET` if using gen2 functions)

### 2. Production Secrets / Config
Current code reads `process.env.CRON_SECRET`. For gen2 functions, add a secret:
```
gcloud secrets create CRON_SECRET --data-file=<(echo -n YOUR_SECRET_VALUE)
```
Then map secret during deploy (e.g., via `firebase functions:secrets:set CRON_SECRET` if using latest CLI secret support).

### 3. Firestore Rules Deploy
```
firebase deploy --only firestore:rules
```
Confirm rules contain vote timing constraints (`withinCloseTime`).

### 4. Build & Deploy Functions + Hosting
From project root:
```
firebase deploy --only functions,hosting
```
This:
- Builds TypeScript functions (tsc) -> `lib/`
- Uploads code & hosting bundle (Vite build triggered automatically by Firebase hosting if using a predeploy script; if not, run manually below):
```
cd apps/web
npm run build
cd ../../
firebase deploy --only hosting
```

### 5. Configure Scheduler Jobs
Create three jobs (example):
1. Open Poll
   - Cron: `0 9 * * *`
   - URL: `https://<region>-<project>.cloudfunctions.net/openPollForToday`
   - Header: `x-cron-secret: YOUR_SECRET`
2. Mark Closing Soon
   - Cron: `*/5 11 * * *`
   - URL: `.../markClosingSoon`
   - Header: secret
3. Close Poll
   - Cron: `30 11 * * *`
   - URL: `.../closePoll`

### 6. Topic Subscription Script (Until Callable Added)
Create a local Node script (not committed) to subscribe tokens:
```js
import admin from 'firebase-admin';
admin.initializeApp();
const tokens=[/* gather from users collection */];
const res = await admin.messaging().subscribeToTopic(tokens,'lunch');
console.log(res);
```
Run with: `node subscribe.js`.

### 7. Data Seeding (Production)
Recreate `settings/global` + initial `shops` as per local section. Ensure `defaultShopId` points to an active shop.

### 8. Role Promotion Workflow
Initially all users are `user`. Promote at least one admin via callable (temporarily invoke with Functions shell or a secured admin script). Example:
```
setUserRole({ uid: 'ADMIN_UID', newRole: 'admin' })
```

### 9. Validation Checklist (Production Smoke)
- [ ] Sign in works (domain enforced).
- [ ] Poll auto-created at open time.
- [ ] Votes update counts + suggestion live.
- [ ] `closing_soon` transition + push notification (ensure tokens subscribed).
- [ ] Poll closes at scheduled time.
- [ ] Manager advances states to delivered.
- [ ] `finalizeDay` run after delivered → funds doc & ledger entries present.
- [ ] Withdrawal entry adds ledger row.
- [ ] PWA install + offline fallback page loads offline.

### 10. Observability
Add (optional) logging dashboards: Cloud Logging for function logs, set alerts on errors. Consider Analytics later.

---
## C. Emulator & Testing Enhancements (Optional but Recommended)

### 1. Add Predeploy Scripts (Automation)
In `firebase.json` add:
```jsonc
{
  "functions": { "source": "functions" },
  "hosting": {
    "public": "apps/web/dist",
    "rewrites": [{"source": "**", "destination": "/index.html"}]
  },
  "predeploy": [
    "npm --prefix apps/web run build"
  ]
}
```
Ensures hosting deploy always uses latest production build output.

### 2. Unit / Integration Tests Roadmap
- Add Vitest tests for `calcFromCounts` parity vs frontend.
- Use Firebase Emulator Suite for funds finalization scenario (seed votes, invoke callable, assert output). Use `@firebase/rules-unit-testing` to test security rules.

### 3. Security Rules Testing Skeleton (Example)
```ts
import { initializeTestEnvironment } from '@firebase/rules-unit-testing';
// ... set up env, load rules from file, run allow/deny assertions
```

### 4. finalizeDay Idempotency
Before writing funds doc, code already checks for existing doc; ensure test covers double invocation.

### 5. Local Cron Simulation
Use curl scripts (with secret header) or simple npm script hitting HTTP functions.

---
## D. Environment Variable Reference
| Variable | Scope | Purpose |
|----------|-------|---------|
| VITE_FIREBASE_API_KEY | Web | Firebase SDK config |
| VITE_FIREBASE_AUTH_DOMAIN | Web | Auth domain |
| VITE_FIREBASE_PROJECT_ID | Web | Project id |
| VITE_FIREBASE_STORAGE_BUCKET | Web | Storage bucket |
| VITE_FIREBASE_MESSAGING_SENDER_ID | Web | FCM sender id |
| VITE_FIREBASE_APP_ID | Web | Firebase app id |
| VITE_FIREBASE_VAPID_KEY | Web | Web Push public key for FCM |
| CRON_SECRET | Functions | Auth header secret for scheduler HTTP calls |

---
## E. Common Pitfalls & Fixes
| Issue | Cause | Resolution |
|-------|-------|-----------|
| Votes rejected | Poll state not open / after closeAt | Confirm state + closeAt timestamp in poll doc |
| No notification | Tokens not subscribed to topic | Run subscription script or implement callable |
| finalizeDay incorrect values | Missing menu prices or discounts | Ensure shop menu populated before voting |
| Delivered state invisible | Not advanced from previous states | Use manager dashboard to progress states sequentially |
| 403 on role actions | Token not refreshed | Click refresh role badge or re-login |

---
## F. Recommended Next Improvements (Pre-Wide Rollout)
1. Callable for topic subscription (subscribe current user token to `lunch`).
2. Inline menu editor with validation & optimistic updates.
3. Funds detail page + CSV export.
4. Comprehensive emulator test suite.
5. Additional notifications (delivered & inactivity reminder).
6. Background sync for offline vote queue (if needed).

---
## G. Quick Command Cheat Sheet
```
# Build & deploy everything
firebase deploy --only functions,hosting

# Deploy only a single function
firebase deploy --only functions:finalizeDay

# Run web dev server
npm --prefix apps/web run dev

# Build web for production
npm --prefix apps/web run build

# Functions type build
npm --prefix functions run build

# Emulators (after adding config)
firebase emulators:start
```

---
## H. Support / Maintenance Tips
- Monitor Firestore usage (read/write counts) after go-live; adjust trigger logic if needed.
- Rotate `CRON_SECRET` periodically (update Scheduler headers accordingly).
- Keep dependencies patched (monthly review) to address security advisories.
- Maintain a minimal CHANGELOG for functional changes (roles, schema tweaks).

---
Feel free to request automation scripts or additional test scaffolds next.
