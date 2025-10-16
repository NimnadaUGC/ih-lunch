# Quick Testing Guide - Manager Functionalities

## Prerequisites
```bash
# Start Firebase emulators
firebase emulators:start

# In another terminal, seed the emulator
SEED_CLEAR=1 SEED_OWNER_EMAIL=nimnada@ideahub.lk \
FIRESTORE_EMULATOR_HOST=localhost:8082 \
FIREBASE_AUTH_EMULATOR_HOST=localhost:9099 \
node scripts/seed-emulator.js

# Start dev server
cd apps/web && npm run dev
```

Access app at: http://localhost:5174 (or whatever port Vite shows)

---

## Test 1: Force Start Today Poll (Date Validation) ✅

### Steps:
1. Sign in as manager/admin (nimnada@ideahub.lk)
2. Go to Manager page
3. Click "Open today's poll" button
4. Confirm the action

### Expected Result:
✅ Poll opens successfully for today's date (2025-10-14)
✅ Poll shows in the UI immediately
✅ State is "open"

### Edge Case Test:
Try to manually call with future date (dev console):
```javascript
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from './lib/firebase';

const fn = httpsCallable(functionsClient, 'forceOpenTodayPoll');
await fn({ date: '2025-10-15' }); // Should FAIL
```

Expected Error:
```
❌ "Cannot force-open poll for 2025-10-15. You can only force-open today's poll (2025-10-14)."
```

---

## Test 2: Quick Poll (Multiple Polls) ✅

### Setup:
- Ensure NO polls exist for today (or clear them via emulator UI)

### Steps:
1. **Scenario A: Quick Poll Only**
   - Click "Start quick 30 min poll"
   - Confirm
   - ✅ Quick poll appears with "Quick" badge
   - ✅ Poll state is "open"
   - ✅ Close time is ~30 minutes from now

2. **Scenario B: Regular Poll + Quick Poll**
   - First, open today's poll (regular poll)
   - Then start a quick poll
   - ✅ UI switches to show the quick poll
   - ✅ Quick poll is prioritized (open state takes precedence)
   - ✅ Both polls exist in database

3. **Scenario C: Closed Regular + Quick Poll**
   - Open regular poll
   - Close it (state: closed)
   - Start quick poll
   - ✅ UI shows quick poll (not closed regular)
   - ✅ Users can vote on quick poll

### Validation:
Check Firestore emulator UI (http://localhost:4000/firestore):
- Look at `polls` collection
- Today's date should have multiple documents
- Each should have correct `state` and `quick` flag
- Quick poll should have `quick: true` field

---

## Test 3: Extend Poll Close Time ✅

### Steps:
1. Open any poll (regular or quick)
2. Click "Extend 10m" or "Extend 30m" button
3. Check poll `closeAt` timestamp in Firestore

### Expected Result:
✅ `closeAt` timestamp increases by 10 or 30 minutes
✅ UI updates to show new close time
✅ No errors in console

---

## Test 4: Poll State Transitions ✅

### Full Workflow:
1. **Open** → Click "Open today's poll"
   - ✅ State: `open`
   
2. **Closing Soon** → Wait until 5 minutes before close time
   - ✅ State: `closing_soon` (manual: update in Firestore)
   
3. **Close** → Click "Close" button
   - ✅ State: `closed`
   - ✅ Voting disabled
   
4. **Order** → Go to Order tab, click "Mark as Ordered"
   - ✅ State: `ordered`
   
5. **En Route** → Click "Mark En Route"
   - ✅ State: `en_route`
   
6. **Delivered** → Click "Mark Delivered"
   - ✅ State: `delivered`
   
7. **Finalize** → Go to Payments tab, click "Finalize Payments"
   - ✅ Creates `funds/{date}` document
   - ✅ Poll marked with `finalizedAt` timestamp
   - ✅ History shows the finalized poll

### Edge Case: Terminate
- Click "Terminate" button at any stage
- ✅ State: `terminated`
- ✅ Poll hidden from users
- ✅ Withdrawals rolled back

---

## Test 5: Multiple Polls in History ✅

### Setup:
1. Create and finalize a regular poll
2. Create and finalize a quick poll (same day)

### Steps:
1. Go to History page
2. Look for today's date (2025-10-14)

### Expected Result:
✅ Both polls appear under the same date heading
✅ Regular poll has "Primary" badge
✅ Quick poll has "Quick" badge
✅ Date shows poll count indicator (e.g., "2 polls")

---

## Test 6: Remind Non-Voters ✅

### Steps:
1. Poll is open
2. Some users have NOT voted yet
3. Click "Remind Non-Voters" button

### Expected Result:
✅ Backend callable executes successfully
✅ (If FCM configured) Push notifications sent to non-voters
✅ No errors in console

---

## Test 7: Avatar Images ✅

### Steps:
1. Sign in with Google account
2. Check that your avatar appears in:
   - Top-right corner (AuthGate)
   - Votes stream (if you voted)
   - Admin users panel

### Expected Result:
✅ Google avatar loads without ERR_FAILED
✅ Images are properly sized (40px typical)
✅ Fallback to initials if image fails
✅ No CORS errors

### Debug:
Check Network tab for avatar URLs - they should look like:
```
https://lh3.googleusercontent.com/.../photo.jpg?sz=40
```
NOT:
```
https://lh3.googleusercontent.com/...=s96-c?s=40  ❌ (broken)
```

---

## Test 8: Pool Fund Operations ✅

### Steps:
1. Go to Manager page → Pool tab
2. Check current pool balance
3. Finalize a poll with shortages
4. Check pool balance updates

### Expected Result:
✅ Pool balance decreases when covering shortages
✅ `fund_ledger` collection has withdrawal entries
✅ Ledger page shows transactions

---

## Test 9: Force Collection (Admin) ✅

### Steps:
1. As admin, go to Manager page → Pool tab
2. Scroll to "Force Collection" section
3. Enter amount (e.g., 500) and reason
4. Submit

### Expected Result:
✅ Pool balance increases
✅ `fund_ledger` has collection entry
✅ Audit log recorded
✅ Success message shown

---

## Common Issues & Fixes

### Issue: "Port 5173 in use"
**Fix**: Vite auto-switches to 5174 or higher - check terminal output

### Issue: "Missing settings/global"
**Fix**: Re-run seed script with `SEED_CLEAR=1`

### Issue: Functions not responding
**Fix**: 
1. Check Firebase emulator is running
2. Rebuild functions: `cd functions && npm run build`
3. Restart emulators

### Issue: Quick poll not showing
**Fix**: 
1. Check Firestore UI - poll should have `quick: true`
2. Verify `listenTodayPoll` is picking up the new poll
3. Force refresh browser (Cmd+Shift+R)

### Issue: Avatar images not loading
**Fix**:
1. Check Network tab for actual URL
2. Verify `Avatar.tsx` has latest URL normalization code
3. Clear browser cache

---

## Success Criteria

All manager functionalities working:
- ✅ Force start today poll (with date validation)
- ✅ Start quick poll (with multi-poll support)
- ✅ Extend close time
- ✅ Close poll manually
- ✅ State transitions (ordered → en route → delivered)
- ✅ Finalize payments
- ✅ Terminate poll
- ✅ Remind non-voters
- ✅ Pool fund operations
- ✅ Force collection (admin only)
- ✅ History shows all polls correctly
- ✅ Avatar images load

---

## Production Deployment

After all tests pass:
```bash
# Build everything
cd functions && npm run build
cd ../apps/web && npm run build

# Deploy
cd ../..
firebase deploy
```

**Reminder**: Set up Cloud Scheduler for automated poll lifecycle!
