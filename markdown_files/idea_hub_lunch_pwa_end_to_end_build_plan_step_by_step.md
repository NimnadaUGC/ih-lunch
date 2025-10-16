# IdeaHub Lunch PWA — End‑to‑End Build Plan (Step‑by‑Step)

> Goal: Build a simple but great‑UI Progressive Web App to coordinate team lunch polls, smart ordering, and pooled fund management — fast — using Firebase (Auth, Firestore, Functions, Hosting, FCM).

---

## 0) TL;DR Architecture
- **Front‑end**: React + Vite + TypeScript + Tailwind (fast dev, excellent UI). Alternative: Vanilla HTML/CSS/JS if you insist.
- **PWA**: Web app manifest + service worker (offline shell + push notifications via FCM).
- **Auth**: Firebase Auth (Google only). **Restrict domain** to `@ideahub.lk` at sign‑in + security rules.
- **Data**: Cloud Firestore (documents/collections). Optional: Cloud Storage for file receipts.
- **Backend**: Cloud Functions for business logic, scheduling, and notifications.
- **Scheduling**: Cloud Scheduler → HTTPS Cloud Functions (open/close polls, reminders).
- **Notifications**: FCM (web push) + in‑app toasts.
- **Hosting / CI**: Firebase Hosting + GitHub Actions.

---

## 1) Feature Scope (from your brief)
### Core
1. **Google Sign‑in** (company accounts only) → roles: **Admin**, **Manager**, **User**.
2. **Recurring Polls** on configured weekdays (e.g., Mon/Tue/Thu), with windows (e.g., 08:30–11:30 open, 11:30–12:00 warnings).
3. **Voting options** per user per polling day:
   - *Brought Lunch* (shares their packet with pool)
   - *Need to Order — Shared* (will share)
   - *Need to Order — Single* (wants individual packet)
   - Category for order: `chicken`, `egg`, `fish` (admin‑configurable; manager can limit per shop)
4. **Auto calculation** of packets to order (see Algorithm below), **Smart Suggestions** if not enough/too many based on people‑per‑packet ratio.
5. **Manager dashboard**: live counts, recommendations, manual override, call shop (tel links), order status timeline.
6. **Funds management**: collect money from users; shared customers pay *price − discount*; singles pay *full price*; compute leftover → **pool**; **withdrawals** with reason; daily history.
7. **Status timeline** (e.g., Poll Open → Closing Soon → Closed → Order Placed → En Route → Delivered) with clear UI.

### Admin
- Configure **shops** (names, numbers, active), **menus** (categories + prices), **discounts** for shared per shop/category, **default shop**, **vote windows**, **weekdays schedule**, **adequacy ratio**.
- Add/remove **managers**; view audit logs; export day summaries.

### PWA & UX
- Installable PWA, offline fallback, push notifications for reminders/non‑voters, responsive mobile‑first UI, Sinhala/English copy.

---

## 2) Data Model (Cloud Firestore)
> All IDs are Firestore auto‑ids unless noted. Timestamps are serverTimestamp.

**`users/{uid}`**
```json
{
  "email": "alex@ideahub.lk",
  "displayName": "Alex",
  "photoURL": "…",
  "role": "user" // "admin" | "manager" | "user"
}
```

**`settings/global`** (singleton)
```json
{
  "activeWeekdays": [1,2,4],           // Mon=1…Sun=7
  "pollOpenTime": "08:30",
  "pollCloseTime": "11:30",
  "warningTimes": ["11:30","11:45","12:00"],
  "defaultShopId": "shop_001",
  "adequacyPeoplePerPacket": 1.45      // can be range 1.3–1.6
}
```

**`shops/{shopId}`**
```json
{
  "name": "Daily Rice",
  "phones": ["077-1234567","011-7654321"],
  "isActive": true,
  "menu": {
    "chicken": {"price": 250, "enabled": true},
    "egg": {"price": 200, "enabled": true},
    "fish": {"price": 250, "enabled": true}
  },
  "sharedDiscountPerPerson": {          // rupees deducted from each shared participant
    "chicken": 50,
    "egg": 50,
    "fish": 50
  }
}
```

**`polls/{pollId}`** — *one per active day*
```json
{
  "date": "2025-09-09",               // local Asia/Colombo
  "state": "open",                     // open | closing_soon | closed | ordered | en_route | delivered | archived
  "openAt": 1694232600000,
  "closeAt": 1694242200000,
  "shopId": "shop_001",
  "adequacyPeoplePerPacket": 1.45,
  "counts": {
    "brought": 0,
    "shared": 0,
    "single": 0
  },
  "calc": {                             // computed snapshot (for fast UI)
    "sharedPackets": 0,
    "singlePackets": 0,
    "totalPacketsToOrder": 0,
    "adequacy": "unknown",             // too_low | good | too_high
    "suggestion": ""
  }
}
```

**`polls/{pollId}/votes/{uid}`**
```json
{
  "choice": "brought" ,               // brought | shared | single
  "category": "chicken",               // if shared or single
  "createdAt": 1694235600000,
  "updatedAt": 1694238600000,
  "paid": false                         // manager flips to true after collection
}
```

**`funds/{date}`** (one doc per day for quick totals)
```json
{
  "date": "2025-09-09",
  "shopId": "shop_001",
  "categoryBreakdown": {
    "shared": {"chicken": {"people": 9, "packets": 5, "collected": 1800, "cost": 1250}},
    "single": {"chicken": {"people": 3, "packets": 3, "collected": 750,  "cost": 750}}
  },
  "poolDelta": 550,                      // collected − cost for the day
  "createdAt": 1694250000000
}
```

**`fund_ledger/{entryId}`** — append‑only double‑entry style
```json
{
  "date": "2025-09-09",
  "type": "collection",                // collection | order_payment | withdrawal | adjustment
  "amount": 250,
  "note": "Shared lunch surplus",
  "pollId": "…",
  "by": "managerUid",
  "createdAt": 1694250000000
}
```

---

## 3) Roles & Access
- **Auth**: Only Google sign‑in. At login, reject emails not ending with `@ideahub.lk`.
- **Roles**: stored in `users/{uid}.role` and mirrored to **custom claims** for security rules.
- **Permissions**:
  - *Admin*: CRUD shops/settings; promote/demote roles; view all.
  - *Manager*: change poll shop, finalize orders, mark paid, create withdrawals.
  - *User*: vote within window; view summaries.

**Security Rules (sketch)**
```js
rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isIdeahub() { return request.auth != null && request.auth.token.email.matches(".*@ideahub.lk$"); }
    function hasRole(r) { return isIdeahub() && request.auth.token.role == r; }

    match /users/{uid} {
      allow read: if isIdeahub();
      allow write: if request.auth.uid == uid || hasRole('admin');
    }

    match /settings/{doc} {
      allow read: if isIdeahub();
      allow write: if hasRole('admin');
    }

    match /shops/{shopId} {
      allow read: if isIdeahub();
      allow write: if hasRole('admin');
    }

    match /polls/{pollId} {
      allow read: if isIdeahub();
      allow write: if hasRole('manager') || hasRole('admin');

      match /votes/{uid} {
        allow read: if isIdeahub();
        allow create, update: if request.auth.uid == uid && resource.data.createdAt < get(/databases/$(database)/documents/polls/$(pollId)).data.closeAt;
        allow update: if hasRole('manager'); // for marking paid
      }
    }

    match /funds/{date} { allow read: if isIdeahub(); allow write: if hasRole('manager') || hasRole('admin'); }
    match /fund_ledger/{id} { allow read: if isIdeahub(); allow create: if hasRole('manager') || hasRole('admin'); }
  }
}
```

> Note: set custom claim `role` at sign‑in via a callable Function if user is in an Admin list or Manager list.

---

## 4) The Ordering Algorithm & Smart Suggestions

### Definitions
- `B` = number of **Brought Lunch** users (packets they bring = `B`).
- `S` = number of **Shared** (Need to Order — Shared) users.
- `I` = number of **Single** (Need to Order — Single) users.
- `P_shared = ceil(S / 2)` — packets to order for shared users (baseline).
- `P_single = I` — packets to order for singles.
- Total people in sharing pool = `S + B`.
- Packets available to the sharing pool = `B + P_shared`.
- Adequacy ratio target (people per packet) = `R` (default 1.45; range 1.3–1.6).

### Adequacy Check
- Current ratio: `actualR = (S + B) / (B + P_shared)`.
- If `actualR > 1.6` → **too low** (not enough packets). If `< 1.3` → **too high** (too many packets). Otherwise **good**.

### Recommendation (auto‑adjust)
- Recommended packets for sharing: `P_shared_reco = max(0, ceil( (S + B) / R ) - B )`.
- Adjustment = `delta = P_shared_reco - P_shared`.
  - If `delta > 0` → **order +delta more** shared packets.
  - If `delta < 0` → **reduce by |delta|** shared packets.

### Examples (from your scenarios)
- **Case 1**: `B=1, S=12, I=0` → baseline `P_shared=6`. Packets to share `= 1 + 6 = 7` for `13` people ⇒ `actualR ≈ 1.86` (>1.6) → **too low**. Recommended `ceil(13 / 1.45) - 1 = 9 - 1 = 8` ⇒ **+2 more**.
- **Case 2**: `B=8, S=4, I=0` → baseline `P_shared=2`. Packets to share `= 8 + 2 = 10` for `12` people ⇒ `actualR = 1.2` (<1.3) → **too high**. Recommended `ceil(12 / 1.45) - 8 = 1` ⇒ **reduce by 1**.

### Cost & Pool Math (per category per shop)
- Let `price[c]` be packet price for category `c` at chosen shop.
- Shared participants pay `price[c] - discount[c]` each.
- Singles pay `price[c]`.
- **Collected** = `Σ_sharedPeople(c) * (price[c] - discount[c]) + Σ_singlePeople(c) * price[c]`.
- **Cost** = `Σ_sharedPackets(c) * price[c] + Σ_singlePackets(c) * price[c]`.
- **Pool delta** = `Collected - Cost` (usually positive for shared orders; flows to `fund_ledger`).

---

## 5) User Flows & Screens

### A) Normal User
1. **Sign‑In (Google)** → domain check.
2. **Home (Today)**: big poll card → choose one: Brought / Need Shared / Need Single; choose category. Show close time.
3. **Status**: after voting → show live counts, your choice, and **timeline** (badges): Open → Closing Soon → Closed → Ordered → Delivered.
4. **Missed vote**: after close, show message *“Voting closed. Contact manager if you still need food”* with a call button (configurable).
5. **History**: your past votes, payments status.

### B) Manager
1. All user features.
2. **Dashboard (Live)**: counts (`B,S,I`) + baseline calc + **Smart Suggestion** banner with one‑click apply.
3. **Order prep**: select shop (default pre‑filled) → see per‑category packet counts, phone numbers → click **Call** → set state to `ordered`.
4. **Collections**: list of voters with amounts due (auto computed) → toggle *Paid*.
5. **Pool & Withdrawals**: view pool balance; create a withdrawal (amount + reason + optional receipt image); ledger list.
6. **History / Export**: day summaries, CSV export.

### C) Admin
- CRUD **Shops**, **Menus**, **Discounts**, **Schedule/Windows**, **Default Shop**, **Adequacy R**, **Managers**.
- View audit logs.

---

## 6) UI/UX Notes (Great UI, Fast dev)
- **Design system**: Tailwind + shadcn/ui (Buttons, Cards, Badges, Progress).
- **Cards**: Poll Card (stateful), Suggestion Banner, Funds widget.
- **Timeline**: 6 steps with icons; progress bar per state.
- **Accessibility**: semantic buttons, focus states; Sinhala/English labels.
- **Empty states**: friendly copy & emojis (lightweight).

---

## 7) Scheduling & Notifications
- **Open poll** job (weekdays in settings) at `pollOpenTime` → create `polls/{date}`, state=`open`, set `closeAt`.
- **Closing soon** job at first `warningTime` → state=`closing_soon` + FCM to non‑voters.
- **Close poll** job at `pollCloseTime` → state=`closed`, freeze votes.
- **Late nudge** jobs (11:45, 12:00) → targeted FCM *“Contact manager if you need food.”*
- **Post‑order**: manager flips states (`ordered` → `en_route` → `delivered`).

> Use Cloud Scheduler → HTTPS Functions with a shared secret; Functions write the `polls` doc and compute `calc` snapshot.

---

## 8) Cloud Functions (outline)
- `onAuthUserCreate`: if email endsWith `@ideahub.lk`, set custom claim `role='user'` and create `users/{uid}`. Else disable account.
- `openPollForToday()`: create or reuse today’s poll using settings; set `state=open`.
- `setClosingSoon()` and `closePoll()`: update state, compute snapshots, notify.
- `recomputePollCalc(pollId)`: idempotent; recomputes counts + algorithm + suggestion text; stored in `polls/{pollId}.calc`.
- `sendReminderToNonVoters(pollId)`: query users not in `votes` → FCM.
- `finalizeDay(pollId)`: after `delivered`, compute `funds/{date}` and append to `fund_ledger`.

**Pseudo (core calc)**
```ts
function computeCalc(B: number, S: number, I: number, R: number) {
  const P_shared = Math.ceil(S / 2);
  const P_single = I;
  const people = S + B;
  const packets = B + P_shared;
  const actualR = people / Math.max(1, packets);

  const P_shared_reco = Math.max(0, Math.ceil(people / R) - B);
  const delta = P_shared_reco - P_shared;

  let adequacy: 'too_low'|'good'|'too_high' = 'good';
  if (actualR > 1.6) adequacy = 'too_low';
  else if (actualR < 1.3) adequacy = 'too_high';

  const suggestion = delta>0 ? `Order +${delta} more shared packet(s)` : (delta<0 ? `Reduce ${Math.abs(delta)} shared packet(s)` : 'Looks good');

  return { P_shared, P_single, totalPacketsToOrder: P_shared + P_single, adequacy, suggestion, actualR };
}
```

---

## 9) PWA Essentials
- **manifest.json**: name, icons, theme color, `display: standalone`.
- **service worker**:
  - Cache app shell (`/`, JS/CSS assets) via Workbox or handcrafted.
  - FCM integration for push.
  - Offline page with last known poll snapshot (read‑only).

---

## 10) Tech Stack Choices (fastest path)
- **Primary**: React + Vite + TypeScript + Tailwind + shadcn/ui + Firebase Web v9 modular.
- **Why**: super fast iterations, great UI out of the box, Firestore reactivity.
- **Alternative 1 (Simplest)**: Vanilla JS + HTMX + Tailwind + Firebase (still fine, but you’ll re‑build lots of state mgmt).
- **Alternative 2**: SvelteKit or Next.js — excellent DX but slightly more setup than Vite SPA.

---

## 11) Project Skeleton
```
apps/
  web/
    index.html
    src/
      main.tsx
      app.tsx
      components/
        PollCard.tsx
        SuggestionBanner.tsx
        ManagerDashboard.tsx
        FundsLedger.tsx
        Timeline.tsx
      pages/
        Home.tsx
        Manager.tsx
        Admin.tsx
        History.tsx
      lib/
        firebase.ts
        auth.ts
        api.ts (firestore queries)
        calc.ts (algorithm)
      styles/tailwind.css
    public/manifest.json
    public/icons/*
functions/
  src/
    auth.onCreate.ts
    scheduler.openPoll.ts
    scheduler.closePoll.ts
    scheduler.reminders.ts
    calc.recompute.ts
    funds.finalize.ts
  package.json
firebase.json
firestore.rules
```

---

## 12) Implementation Steps (Day‑by‑Day)
**Day 1–2: Bootstrap**
- Create Firebase project; enable Auth (Google), Firestore, Functions, Hosting, FCM.
- Vite React app; Tailwind; shadcn/ui; set up Firebase SDK; scaffold pages.
- Auth guard; domain allowlist; create `users` on first login.

**Day 3: Data & Rules**
- Create `settings/global`, sample `shops/*`.
- Security rules + custom claims flow; seed an admin user.

**Day 4: Poll Basics**
- Poll list/create for today; vote UI; write to `polls/{id}/votes/{uid}`; live counts.

**Day 5: Algorithm & Suggestion**
- Implement `computeCalc`; display banner with one‑click apply to update `calc`.

**Day 6: Manager Dashboard**
- Per‑category breakdown; choose shop; tel: buttons; state changes; mark as paid.

**Day 7: Funds & Ledger**
- Compute amounts due, collections toggles, pool ledger, withdrawals with receipts (Storage).

**Day 8: Scheduler & Notifications**
- Cloud Scheduler → open/close/reminders; FCM topic for non‑voters; service worker push.

**Day 9: PWA polish & History**
- Manifest, icons, offline shell; history pages; CSV export.

**Day 10: QA & Deploy**
- Unit tests (calc); e2e happy path; GitHub Actions → Firebase Hosting; custom domain.

---

## 13) Key Queries (Firestore)
- **Live counts**:
  - `brought = count(votes where choice == 'brought')`
  - `shared = count(choice == 'shared')`
  - `single = count(choice == 'single')`
- **Non‑voters**: `users` minus `votes` (Cloud Function joins or maintain a `votedUserIds` set on poll doc for speed).

---

## 14) Example UI Copy (Sinhala/English)
- *Poll open until 11:30* → "ඡන්දකරණය 11:30 දක්වා" / "Voting open until 11:30".
- *Missed vote* → "ඔබට ආපදාන අවශ්‍යද? කළමනාකරුවා අමතන්න" / "Missed the poll? Contact a manager".
- *Suggestion* → "Packets seem low for sharing (+2 recommended)".

---

## 15) Risks & Mitigations
- **Late vote after order**: lock at `closed`; show contact manager CTA.
- **Role drift**: audit logs for manager actions.
- **Config complexity**: keep defaults; one default shop; sensible R=1.45.
- **Cash tracking**: show per‑user *paid* toggle + daily reconciliation widget.

---

## 16) Stretch Ideas (Later)
- Google Sheets sync (daily summary).
- Telegram/WhatsApp bot mirroring live counts.
- Multi‑team/multi‑org support.
- Simple ML to predict needed packets from history.

---

## 17) Ready‑to‑Use Seed Data
```json
// settings/global
{
  "activeWeekdays": [1,2,4],
  "pollOpenTime": "08:30",
  "pollCloseTime": "11:30",
  "warningTimes": ["11:30","11:45","12:00"],
  "defaultShopId": "daily_rice",
  "adequacyPeoplePerPacket": 1.45
}

// shops/daily_rice
{
  "name": "Daily Rice",
  "phones": ["077 548 5614"],
  "isActive": true,
  "menu": {
    "chicken": {"price": 250, "enabled": true},
    "egg": {"price": 200, "enabled": true},
    "fish": {"price": 250, "enabled": true}
  },
  "sharedDiscountPerPerson": {"chicken": 50, "egg": 50, "fish": 50}
}
```

---

## 18) What You’ll Have at the End
- Installable PWA that your team can open on phones.
- One‑tap voting; live suggestions; manager call‑to‑order.
- Clean funds ledger with withdraw reasons.
- Admin controls for all configs.

> Next action: decide **React SPA** vs **Vanilla JS**. If you say “React”, I’ll generate a starter repo structure with boilerplate code (auth, Firestore, calc, PWA, and a minimal Manager dashboard) in the next step.

