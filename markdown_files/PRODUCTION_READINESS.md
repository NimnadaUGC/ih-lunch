# Production Readiness - IH-FOODY ✅

## Pre-Deployment Checklist

### 1. Security Audit ✅

#### Cloud Functions Authorization
All sensitive operations are protected:

| Function | Authorization | Status |
|----------|--------------|--------|
| `forceOpenTodayPoll` | manager/admin | ✅ |
| `startQuickPoll` | manager/admin | ✅ |
| `extendPollClose` | manager/admin | ✅ |
| `finalizeDay` | manager/admin | ✅ |
| `setUserRole` | admin only | ✅ |
| `createWithdrawal` | manager/admin | ✅ |
| `rollbackPollWithdrawals` | manager/admin | ✅ |
| `createForceCollection` | manager/admin | ✅ |
| `remindNonVoters` | manager/admin | ✅ |
| `subscribeLunchTopic` | authenticated | ✅ |
| `ensureOwnerAdmin` | self (owner email match) | ✅ |
| HTTP Endpoints (cron) | CRON_SECRET header | ✅ |

#### Firestore Security Rules
- Deployed: `firestore.rules`
- Vote timing constraints: ✅ enforced
- User collection: authenticated only
- Admin collections: admin-only write

---

### 2. Environment Configuration ✅

#### Required Production Variables
```bash
# Firebase SDK
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=

# Web Push (FCM)
VITE_FIREBASE_VAPID_KEY=

# Admin
VITE_OWNER_EMAIL=

# Functions (set via firebase functions:config:set)
app.owner_email=
CRON_SECRET= (Secret Manager)
```

#### Development-Only Variables (REMOVED from production)
- ~~VITE_FIREBASE_EMULATORS~~
- ~~VITE_DEBUG_ENV~~
- ~~VITE_FUNCTIONS_EMULATOR_HOST~~
- ~~VITE_FUNCTIONS_EMULATOR_PORT~~

---

### 3. UI Cleanup ✅

#### Removed from Production Build
- ✅ `<EnvCheck />` component (dev warnings banner)
- ✅ `<DevUtilities />` component (seed buttons, debug role, force actions)
- ✅ Development-only console logs
- ✅ Emulator-specific code paths

#### Production UI
- Clean header without debug warnings
- Manager/Admin actions available only via proper authenticated routes
- No exposed dev utilities or seed functions

---

### 4. Feature Flags ✅

#### Enabled for Production
```typescript
// functions/src/index.ts
const ENABLE_AUTOMATION = true; // ✅ Auto poll scheduling
```

#### CORS Configuration
```typescript
// Controlled via CORS_ALLOWED_ORIGINS env var or defaults to '*'
// Production: Set to specific origins for security
```

---

### 5. Database Migration ✅

#### Collections Schema
| Collection | Purpose | Required |
|-----------|---------|----------|
| `settings/global` | App configuration | ✅ Yes |
| `shops/{shopId}` | Shop/caterer details | ✅ Yes |
| `users/{uid}` | User metadata | ✅ Auto-created |
| `ops/pool` | Fund pool balance | ✅ Auto-updated |
| `polls/{pollId}` | Daily/quick polls | Auto-created |
| `funds/{date}` | Finalized summaries | Created on finalize |
| `fund_ledger/{id}` | Pool transactions | Created on finalize |
| `audit_logs/{id}` | Audit trail | Auto-logged |

#### Required Seed Data for Production
```bash
# Use seed-emulator-prod.js for initial setup
FIRESTORE_EMULATOR_HOST=localhost:8082 npm run seed:emulator:prod

# Then manually verify in Firebase Console:
# - settings/global exists with valid times
# - shops/mainShop exists with menu
# - ops/pool exists with currentBalance: 0
```

---

### 6. Cloud Scheduler Setup ✅

Create these jobs in Google Cloud Console:

#### Daily Poll Scheduler
```
Name: open-poll-daily
Schedule: 0 8 * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/openPollForToday
Headers: x-cron-secret: <CRON_SECRET>
```

#### Closing Soon Reminder
```
Name: poll-closing-soon
Schedule: */5 11 * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/markClosingSoon
Headers: x-cron-secret: <CRON_SECRET>
```

#### Auto Close Poll
```
Name: close-poll-auto
Schedule: 30 11 * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/closePoll
Headers: x-cron-secret: <CRON_SECRET>
```

#### Auto Mark En Route
```
Name: mark-enroute-auto
Schedule: 5 15 * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/markEnRouteIfOrdered
Headers: x-cron-secret: <CRON_SECRET>
```

#### Auto Mark Delivered
```
Name: mark-delivered-auto
Schedule: 8 15 * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/markDeliveredIfEnRoute
Headers: x-cron-secret: <CRON_SECRET>
```

#### Next Actions Tick (optional enhanced scheduler)
```
Name: next-actions-tick
Schedule: * * * * *
Timezone: Asia/Colombo
URL: https://<region>-<project>.cloudfunctions.net/nextActionsTickHttp
Headers: x-cron-secret: <CRON_SECRET>
```

---

### 7. Deployment Commands

#### Full Production Deploy
```bash
# 1. Build functions
cd functions && npm run build

# 2. Build web app
cd ../apps/web && npm run build

# 3. Deploy everything
cd ../.. && firebase deploy

# Or deploy selectively:
firebase deploy --only functions
firebase deploy --only hosting
firebase deploy --only firestore:rules
```

#### Verify Deployment
```bash
# Check functions
firebase functions:log

# Check hosting
curl https://<project>.web.app

# Test callable
# Use Firebase console or client SDK
```

---

### 8. Post-Deployment Verification

#### Smoke Tests
- [ ] Sign in with @ideahub.lk account works
- [ ] Avatar images load without errors
- [ ] Today's poll auto-opens at configured time
- [ ] Manager can force-open today's poll
- [ ] Manager can start quick poll (30 min)
- [ ] Voting updates counts in realtime
- [ ] Poll closes automatically at close time
- [ ] Manager can advance states (ordered → en route → delivered)
- [ ] Payments panel works (finalize payments)
- [ ] finalizeDay callable creates funds summary
- [ ] History shows multiple polls per day correctly
- [ ] Ledger shows fund pool balance
- [ ] No console errors or dev warnings visible

#### Performance Checks
- [ ] PWA install prompt works
- [ ] Offline fallback page loads
- [ ] Avatar images cached after first load
- [ ] Firestore reads optimized (using limits)

---

### 9. Monitoring & Alerts

#### Firebase Console
- Functions → Logs: Check for errors
- Firestore → Usage: Monitor read/write counts
- Authentication → Users: Verify sign-ins
- Cloud Messaging → Notifications: Test FCM delivery

#### Recommended Alerts
- Set up error rate alerts on Cloud Functions
- Monitor Firestore quota usage
- Track authentication failures

---

### 10. Known Limitations & Future Enhancements

#### Current Limitations
- FCM topic subscription must be done via callable (no auto-subscribe yet)
- External avatar URLs may fail in some network conditions (gracefully degrades to initials)
- Multi-poll finalization requires separate callable invocations

#### Planned Enhancements
- Auto-subscribe users to FCM topic on first login
- Category-wise breakdown drill-down in History
- CSV export for fund ledger
- Weekly/monthly summaries

---

## Production-Ready Status

| Component | Status | Notes |
|-----------|--------|-------|
| Authentication | ✅ Ready | Google OAuth with @ideahub.lk domain enforcement |
| Authorization | ✅ Ready | Role-based access (admin/manager/user) |
| Cloud Functions | ✅ Ready | All callables and HTTP endpoints secured |
| Firestore Rules | ✅ Ready | Vote timing, auth checks enforced |
| UI/UX | ✅ Ready | Clean production build, no dev utilities |
| PWA | ✅ Ready | Manifest, service worker, offline fallback |
| Automation | ✅ Ready | Scheduler enabled, auto-poll flow active |
| History | ✅ Ready | Multi-poll per day support |
| Avatar Images | ✅ Ready | Fixed Google URL normalization |
| Environment Config | ✅ Ready | Dev warnings removed from production |

---

## Rollback Plan

If issues arise post-deployment:

1. **Disable Automation**
   ```typescript
   // functions/src/index.ts
   const ENABLE_AUTOMATION = false;
   ```
   Then `firebase deploy --only functions`

2. **Revert Frontend**
   ```bash
   git revert <commit-hash>
   firebase deploy --only hosting
   ```

3. **Emergency Access**
   - Use Firebase console to manually adjust Firestore data
   - Use Functions shell for emergency callables:
     ```bash
     firebase functions:shell
     > setUserRole({ uid: 'ADMIN_UID', newRole: 'admin' })
     ```

---

## Support Contacts

- **Technical Owner**: nimnada@ideahub.lk
- **Firebase Project**: ideahub-lunch
- **Deployment Region**: us-central1

---

**Last Updated**: 14 October 2025  
**Version**: 1.0.0 (Production Ready)  
**Status**: ✅ READY FOR DEPLOYMENT
