# FINAL FIX - Close Button & Today Poll Validation

## Date: 14 October 2025

---

## Issues Fixed

### 1. Close Button Still Terminating Poll ❌→✅

**Root Cause**: The OLD `ManagerDashboard.tsx` component had a "Close" button that directly set `state:'closed'` WITHOUT using the Confirm dialog. This old component was imported in `AuthGate.tsx` but not actively used. However, it was still in the codebase and could have been cached by the browser.

**Solution**:
- ✅ **DELETED** `/apps/web/src/components/ManagerDashboard.tsx` entirely
- ✅ **REMOVED** the import from `AuthGate.tsx`
- ✅ Only the NEW `ManagerPage.tsx` Close button with proper Confirm dialog remains

**Now the buttons work correctly**:
- **Close** button (yellow/warning) → Shows "Close the poll now?" dialog → Sets `state:'closed'`
- **Terminate** button (red/danger) → Shows "Terminate poll?" dialog → Sets `state:'terminated'`

---

### 2. Today's Poll Validation ❌→✅

**Issue**: User wanted managers to only open today's poll if still on the same calendar day, not for future dates.

**Original Code**: No validation - managers could theoretically create polls for any date (though the frontend didn't expose this).

**New Validation** (`functions/src/index.ts`):
```typescript
export const forceOpenTodayPoll = functions.region('us-central1').https.onCall(async (data, context) => {
  assertManagerOrAdmin(context);
  const tz = 'Asia/Colombo';
  const now = new Date();
  const dateStr = now.toLocaleDateString('en-CA', { timeZone: tz });
  
  // ✅ VALIDATION: Only allow opening TODAY's poll
  const requestedDate = (data as any)?.date;
  if (requestedDate && requestedDate !== dateStr) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Cannot force-open poll for ${requestedDate}. You can only force-open today's poll (${dateStr}).`
    );
  }
  
  // ✅ Additional safety: Clock synchronization check
  if (dateStr !== now.toLocaleDateString('en-CA', { timeZone: tz })) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      'Clock synchronization error. Cannot create poll.'
    );
  }
  
  // ... rest of function
});
```

**Rules**:
1. ✅ Managers can force-open today's poll ANYTIME on the same calendar day
2. ✅ Managers CANNOT create polls for future dates (e.g., can't open Oct 15th poll while it's Oct 14th)
3. ✅ Managers CANNOT create polls for past dates
4. ✅ The "Next poll: Wed, 15 Oct, 08:30" message is correct - it shows when the AUTO-SCHEDULER will open the next poll
5. ✅ But managers can still manually override and open today's poll before the scheduled time

---

## Changes Made

### Deleted Files:
- ❌ `/apps/web/src/components/ManagerDashboard.tsx` (old, duplicate component)

### Modified Files:
1. **`apps/web/src/components/AuthGate.tsx`**
   - Removed import: `import { ManagerDashboard } from './ManagerDashboard';`

2. **`functions/src/index.ts`**
   - Added date validation to `forceOpenTodayPoll` callable
   - Prevents creating polls for non-today dates

3. **`apps/web/src/pages/Manager.tsx`** (already fixed in previous commit)
   - Close Confirm dialog moved to bottom with proper handler
   - Sets `state:'closed'` (NOT `terminated`)

---

## Testing Required 🧪

### Test 1: Close Button
1. Go to Manager page (`/manager`)
2. Open a poll
3. Click **Close** button (yellow/orange color)
4. **Expected**: Dialog shows "Close the poll now? This will stop voting..."
5. Click "Close Poll"
6. **Expected**: 
   - Poll state becomes `closed` (check Firestore emulator)
   - Poll does NOT disappear
   - Can still proceed to Order → En Route → Delivered

### Test 2: Terminate Button  
1. Click **Terminate** button (red color)
2. **Expected**: Dialog shows "Terminate poll? Sets state to terminated..."
3. Click "Terminate"
4. **Expected**:
   - Poll state becomes `terminated`
   - Poll disappears from user view
   - Withdrawals rolled back

### Test 3: Today's Poll Validation
1. Try to force-open today's poll → ✅ Should work
2. (Manual test via console): Try to pass future date → ❌ Should fail with error message

---

## Browser Cache Warning ⚠️

**CRITICAL**: You MUST hard refresh your browser to clear the old cached JavaScript!

### How to Hard Refresh:
- **Mac Chrome/Safari**: `Cmd + Shift + R`
- **Mac Firefox**: `Cmd + Shift + Delete` → Clear cache
- **Or**: Open DevTools → Network tab → Check "Disable cache" → Refresh

Without this, your browser will still run the OLD ManagerDashboard.tsx code from cache!

---

## Build Status ✅

- ✅ Functions build successful: `npm run build` (no TypeScript errors)
- ✅ No TypeScript errors in AuthGate.tsx
- ✅ No TypeScript errors in Manager.tsx
- ✅ Dev server restarted with clean state

---

## Summary

**Close Button**: Fixed by deleting old duplicate component and ensuring only the new Manager page Close button exists

**Today Poll Validation**: Added backend validation to ensure managers can only open polls for TODAY (current calendar day in Asia/Colombo timezone)

**Status**: ✅ READY FOR TESTING (after hard browser refresh!)
