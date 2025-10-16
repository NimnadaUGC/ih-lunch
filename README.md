# IdeaHub Lunch PWA

Initial scaffold created. Next steps:

1. Install dependencies for web app:
   ```bash
   cd apps/web
   npm install
   npm run dev
   ```
2. Copy `.env.example` to `.env.local` and fill Firebase values.
3. Initialize Firebase project locally:
   ```bash
   firebase init (if not already)
   ```
4. Run unit tests:
   ```bash
   npm test
   ```
5. Set Cloud Functions runtime config (cron secret):
   ```bash
   firebase functions:config:set scheduler.secret=YOUR_SECRET
   ```
6. Deploy hosting & functions when ready:
   ```bash
   firebase deploy
   ```

### Cloud Function Endpoints (HTTP)
After deploy (region default), call via:
```
https://<region>-<project>.cloudfunctions.net/openPollForToday
https://<region>-<project>.cloudfunctions.net/closePoll
```
Headers: `x-cron-secret: YOUR_SECRET` for both.

Use Cloud Scheduler to trigger open/close at configured times.

Planned features per architecture doc in `idea_hub_lunch_pwa_end_to_end_build_plan_step_by_step.md`.

### Role Notes
- After promoting a user with `setUserRole` callable, they must refresh token (click 'refresh' badge) or re-login to see Manager/Admin views.
- Manager/Admin routes protected via lightweight client guard plus Firestore security rules & callable enforcement.

### LAN Testing Notes (Auth)
- Add hosts to Authorized domains (no ports): `localhost`, `127.0.0.1`, and your LAN IP (e.g., `192.168.110.42`).
- Keep `VITE_FIREBASE_AUTH_DOMAIN` as your Firebase domain (e.g., `ideahub-lunch.firebaseapp.com`).
- Run the dev server exposed on LAN and browse from your phone:
   ```bash
   npm run dev -- --host
   ```
