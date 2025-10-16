# IdeaHub Lunch PWA – Features & Deployment Guide

_Last updated: 2025-09-10_

## 1. Overview
A Progressive Web App + Firebase backend for coordinating daily lunch polls, smart packet ordering, pooled fund tracking, and basic notifications for the IdeaHub team.

## 2. Current Feature Inventory
**Authentication & Roles**
- Google Sign-In (restricted to `@ideahub.lk`).
- Auto sign-out for wrong domain.
- Custom role claims: `user`, `manager`, `admin` (manual callable + token refresh).

**Poll Lifecycle**
- States: `open → closing_soon → closed → ordered → en_route → delivered` then day finalization.
- Automatic transition to `closing_soon` (scheduled HTTP function `markClosingSoon`).
- Manual transitions (manager/admin) for subsequent states via UI.
- Close endpoint (`closePoll`) for scheduler.

**Voting**
- Choices: `brought | shared | single` with category (for shared & single).
- Dynamic category list sourced from active shop menu.
- Incremental Firestore trigger keeps aggregate counts & derived calculation (`calc`).

**Adequacy Algorithm**
- Computes shared packet needs, adequacy classification, ratio, and suggestion delta.
- Manager can apply suggestion (override stored in poll document).

**Shops & Menu**
- Add shop, activate/deactivate.
- Menu categories with: price + per-person shared discount.
- (Current UI uses browser prompts for edits – improvement recommended.)

**Global Settings**
- `pollCloseTime`, `adequacyPeoplePerPacket`, `defaultShopId` editable by admin.

**Funds & Ledger**
- `finalizeDay` callable: calculates category breakdown (shared & single), cost vs collected, surplus/deficit (`poolDelta`).
- Surplus/deficit recorded to `fund_ledger`.
- Withdrawals via `createWithdrawal` callable.
- Ledger page: filter by collection / withdrawal + net total.
- History page lists recent daily fund summaries.

**Notifications (FCM)**
- Client captures and stores FCM token in user doc (`fcmTokens`).
- `markClosingSoon` sends topic notification to `lunch` (server topic subscription still manual).

**PWA / Offline**
- Service worker: app shell caching + offline fallback page.
- Manifest for installable experience.

**Security (Firestore Rules)**
- Domain & role gating.
- Shop/settings writes restricted (admin).
- Poll vote writes allowed only if state in `open|closing_soon` AND before `closeAt` server timestamp.
- Ledger creation restricted to manager/admin.

**Code & Tooling**
- Frontend: React 18 + Vite + TypeScript + Tailwind CSS.
- Backend: Firebase Functions (TypeScript) + Firestore.
- Unit tests (algorithm) using Vitest.

## 3. Architecture Summary
| Layer | Technology | Notes |
|-------|------------|-------|
| Frontend SPA | React + Vite | Fast dev, PWA shell. |
| State / Data | Firestore | Real-time poll & vote streams. |
| Business Logic | Cloud Functions | Scheduling endpoints + triggers + funds calc. |
| Auth | Firebase Auth | Google provider + custom claims. |
| Notifications | FCM Web | Token stored; topic approach for reminders. |
| Storage | Firestore Collections | `polls`, `votes`, `shops`, `settings`, `funds`, `fund_ledger`, `users`. |

## 4. Deployment Prerequisites
- Node.js 18+ installed.
- Firebase CLI: `npm i -g firebase-tools`.
- Firebase project created.
- Enable in Firebase Console:
  - Authentication (Google provider)
  - Firestore
  - Cloud Functions
  - Cloud Messaging
  - (Optional) Cloud Scheduler (in GCP console)
- Web Push certificate (VAPID key) generated for FCM.

## 5. Environment Variables (`apps/web/.env.local`)
```
VITE_FIREBASE_API_KEY=...
VITE_FIREBASE_AUTH_DOMAIN=...
VITE_FIREBASE_PROJECT_ID=...
VITE_FIREBASE_STORAGE_BUCKET=...
VITE_FIREBASE_MESSAGING_SENDER_ID=...
VITE_FIREBASE_APP_ID=...
VITE_FIREBASE_VAPID_KEY=...
```
(Values from your Firebase web app config & Cloud Messaging Web Push certificate.)

## 6. Step-by-Step Deployment (Beginner Friendly)
1. Clone repository.
2. Install web dependencies:
   - `cd apps/web`
   - `npm install`
3. Install functions dependencies:
   - `cd ../../functions`
   - `npm install`
4. Login & select project:
   - `firebase login`
   - `firebase use <project-id>`
5. Create `.env.local` under `apps/web` with the variables above.
6. (Optional) Run locally:
   - `cd apps/web`
   - `npm run dev` (verify sign-in, etc.)
7. Firestore rules deploy:
   - From repo root: `firebase deploy --only firestore:rules`
8. Seed Firestore documents (via Console or script):
   - `settings/global`:
     ```json
     {
       "pollCloseTime": "11:30",
       "adequacyPeoplePerPacket": 1.45,
       "defaultShopId": "<yourShopId>"
     }
     ```
   - `shops/<yourShopId>`:
     ```json
     {
       "name": "Sample Caterer",
       "isActive": true,
       "menu": { "chicken": { "price": 500, "enabled": true } },
       "sharedDiscountPerPerson": { "chicken": 50 }
     }
     ```
9. Functions secret (cron) setup (Gen2 recommended):
   - Create a strong secret value.
   - In GCP: Secret Manager -> create `CRON_SECRET`.
   - Deploy functions referencing secret (adjust `firebase.json` or CLI command with `--secret`).
   - Current code reads `process.env.CRON_SECRET`.
10. Deploy functions & hosting:
    - From repo root: `firebase deploy --only functions,hosting`
11. Cloud Scheduler jobs (HTTP target + header `x-cron-secret: <secret>`):
    - Open poll: daily 09:00 local → function `openPollForToday`.
    - Mark closing soon: every 5 mins between 11:05–11:20 → `markClosingSoon`.
    - Close poll: daily 11:30 → `closePoll`.
12. Role assignment:
    - Use callable `setUserRole` (manager/admin) from a temporary script or Functions shell.
13. Topic subscription (temporary manual):
    - Collect user tokens from Firestore (`users.*.fcmTokens`).
    - Use Admin SDK script to subscribe: `admin.messaging().subscribeToTopic(tokens, 'lunch')`.
14. Functional smoke test:
    - Open poll (wait for scheduler or manually call HTTP with header).
    - Cast varied votes, observe counts & suggestion.
    - Wait for `closing_soon` notification.
    - Close poll + progress states + finalize day.
    - Check `funds/<date>` & `fund_ledger` entries.
15. Installable PWA test: Add to home screen; open offline to confirm offline page fallback.
16. (Optional) Add GitHub Actions CI for lint, test, preview channel deploy.

## 7. Scheduler Examples (cron-style)
| Action | Example Cron | Notes |
|--------|--------------|-------|
| openPollForToday | `0 9 * * *` | 09:00 daily |
| markClosingSoon | `*/5 11 * * *` | Every 5 mins during 11:00 hour (add conditional in function) |
| closePoll | `30 11 * * *` | 11:30 daily |

Be sure each Scheduler job sets header: `x-cron-secret: <CRON_SECRET>`.

## 8. Post-Deployment Checklist
- [ ] Rules deployed & enforced (test unauthorized write).
- [ ] At least one shop & settings/global exist.
- [ ] Poll opens via scheduler.
- [ ] Vote counts update live.
- [ ] Closing soon state & notification fired.
- [ ] Poll can be closed and progressed through states.
- [ ] `finalizeDay` outputs funds doc & ledger entry.
- [ ] Withdrawal entry appears in ledger.
- [ ] PWA offline fallback works.
- [ ] Manager/admin UI visible after role claim refresh.

## 9. Known Gaps Before Wider Production
| Area | Gap | Recommendation |
|------|-----|----------------|
| Menu Editing | Browser prompts | Replace with inline form + validation |
| Topic Subscription | Manual script needed | Add callable to subscribe current token to `lunch` |
| Tests | Only calc unit test | Add emulator tests for funds, vote trigger, security rules |
| Notifications | Only closing soon | Add delivered & inactivity reminders |
| UX | Minimal error feedback | Add toast/error boundary |
| Idempotency | finalizeDay race possible if called twice | Lock via transaction flag or existence check (partial) |
| Security | Role change logging absent | Add audit log collection |
| SW Caching | Only shell | Add runtime caching for shops/settings (stale-while-revalidate) |

## 10. Troubleshooting
| Symptom | Likely Cause | Fix |
|---------|-------------|-----|
| User instantly signed out | Wrong email domain | Use @ideahub.lk account |
| Votes not updating | Poll missing / wrong date | Verify poll doc date & state open |
| No closing soon notification | Scheduler not set or tokens not subscribed | Check job logs, topic subscription |
| finalizeDay fails | Missing shop/menu or pollId | Ensure `shopId` & shop document exist |
| FCM token null | Permission denied or missing VAPID | Allow notifications & verify VAPID key |

## 11. Backlog (Prioritized Recommendations)
1. Topic subscription callable + client hook.
2. Menu & discount inline editor UI.
3. Funds detail view + CSV export.
4. Emulator-based test suite (calc, finalizeDay, security rules, vote trigger).
5. Additional notifications (delivered, inactivity reminder at T−30m).
6. CI pipeline & preview deployments.
7. Offline caching enhancements and background sync for pending votes (if added later).

## 12. Quick Local Dev Commands
```
# Web dev
cd apps/web
npm run dev

# Run tests
npm test

# Build functions
cd ../../functions
npm run build

# Deploy selective
firebase deploy --only functions:finalizeDay
```

## 13. Safety Notes
- Never commit real secrets into the repo (.env files are gitignored).
- Restrict `setUserRole` usage; consider allowlist or approval workflow.
- Monitor Firestore usage after enabling production traffic (optimize indexes if needed).

---
**Questions / Next Steps**: Use the backlog list to plan incremental improvements prior to broad internal rollout.
