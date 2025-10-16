# Fix: Prevent Creating Polls After Day is Finalized

## Date: 14 October 2025

---

## Problem Description

**Scenario**:
1. Today (Oct 14) - Regular poll created, completed, and **finalized** (delivered + finalizedAt exists)
2. Manager sees "Next poll: Wed, 15 Oct, 08:30"
3. Manager clicks "Open today's poll" button
4. ❌ System creates a NEW poll for Oct 14 (even though day is already done!)
5. When trying to close this extra poll → causes confusion and issues

**Root Issue**: No validation to prevent creating polls after the day is already finalized.

---

## Solution

### Rule: **Once a day is finalized, no more polls can be created for that day**

A finalized poll means:
- `state === 'delivered'` AND
- `finalizedAt` timestamp exists

This indicates the accounting is done, funds are recorded, and the day is COMPLETE.

---

## Implementation

### Backend Validation (`functions/src/index.ts`)

Added check in `forceOpenTodayPoll` callable:

```typescript
export const forceOpenTodayPoll = functions.region('us-central1').https.onCall(async (data, context) => {
  // ... existing validation ...
  
  const todays = await pollsCol.where('date','==', dateStr).get();
  
  // VALIDATION 1: Prevent if active poll exists (open/closing_soon)
  const active = todays.docs.find(d => {
    const s = (d.data() as any).state;
    return s === 'open' || s === 'closing_soon';
  });
  if (active) {
    return { status:'exists', id: active.id, message: 'An active poll already exists for today.' };
  }
  
  // ✅ NEW VALIDATION 2: Prevent if today already has a FINALIZED poll
  const finalized = todays.docs.find(d => {
    const data = d.data() as any;
    return data.state === 'delivered' && data.finalizedAt;
  });
  if (finalized) {
    throw new functions.https.HttpsError(
      'failed-precondition',
      `Today's poll is already finalized. Cannot create another poll for ${dateStr}. Wait until tomorrow to open a new poll.`
    );
  }
  
  // ... create poll ...
});
```

---

### Frontend Validation (`apps/web/src/lib/api.ts`)

Added same check in `openTodayPollFromSettings`:

```typescript
export async function openTodayPollFromSettings() {
  const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
  const existing = await getDocs(query(collection(db,'polls'), where('date','==', today)));
  
  // Check if active poll exists
  const activeExists = existing.docs.find(d => {
    const state = d.get('state');
    return state === 'open' || state === 'closing_soon';
  });
  if (activeExists) return { id: activeExists.id, status: 'exists' } as const;
  
  // ✅ NEW: Check if today already has a finalized poll
  const finalizedExists = existing.docs.find(d => {
    const state = d.get('state');
    const finalizedAt = d.get('finalizedAt');
    return state === 'delivered' && finalizedAt;
  });
  if (finalizedExists) {
    throw new Error('Today\'s poll is already finalized. Cannot create another poll for today.');
  }
  
  // ... create poll ...
}
```

---

### UI Error Handling (`apps/web/src/pages/Manager.tsx`)

Added error message display:

```typescript
const [errorMsg, setErrorMsg] = useState<string|null>(null);

const openToday = async () => { 
  try { 
    setErrorMsg(null);
    setCalling(true); 
    await openTodayPollWithFallback(); 
  } catch (e: any) {
    const msg = e?.message || 'Failed to open poll';
    setErrorMsg(msg);
    console.error('Open today poll error:', e);
  } finally { 
    setCalling(false); 
  } 
};
```

UI displays error:
```tsx
{errorMsg && (
  <div className="mt-2 text-[11px] text-rose-600 bg-rose-50 border border-rose-200 rounded px-2 py-1.5">
    {errorMsg}
  </div>
)}
```

---

## Behavior After Fix

### Scenario 1: Normal Day (No Finalized Poll)
✅ Manager can force-open today's poll
✅ Manager can start quick polls
✅ Everything works as before

### Scenario 2: Day Already Finalized
1. Manager sees "No poll yet" + "Next poll: Tomorrow"
2. Manager clicks "Open today's poll"
3. ❌ **Error shown**: "Today's poll is already finalized. Cannot create another poll for today."
4. ✅ Manager understands they need to wait until tomorrow
5. ✅ No confusing extra poll created

### Scenario 3: Multiple Polls Same Day (NOT finalized)
✅ First poll: Regular poll at 8:30 AM
✅ Second poll: Quick poll at 2:00 PM
✅ Third poll: Another quick poll at 4:00 PM
✅ All allowed UNTIL one is finalized
❌ After finalization: No more polls can be created

---

## Timeline Example

**Tuesday, Oct 14, 2025**:
- 08:30 AM: Auto poll opens
- 11:30 AM: Poll closes
- 12:00 PM: Marked as ordered
- 12:30 PM: Marked as en route
- 01:00 PM: Marked as delivered
- 01:15 PM: Manager finalizes payments → `finalizedAt` timestamp set
- ✅ **Day is now DONE**

**If manager tries to open poll again**:
- ❌ Backend throws error: "Today's poll is already finalized..."
- ❌ Frontend shows error message in red box
- ✅ Manager knows to wait until tomorrow

**Wednesday, Oct 15, 2025**:
- 00:00 AM: New day begins
- ✅ Manager can now force-open today's poll (Oct 15)
- ✅ Or wait for auto-scheduler at 08:30 AM

---

## What This DOESN'T Affect

✅ **Quick polls** - Still work (if day not finalized)
✅ **Multiple polls per day** - Still allowed (if day not finalized)
✅ **Regular workflow** - Unchanged
✅ **Manager actions** - All other buttons work normally
✅ **Extend close time** - Still works
✅ **State transitions** - Still work (ordered → en route → delivered)

---

## Files Modified

1. **`functions/src/index.ts`**
   - Added finalized poll check in `forceOpenTodayPoll`
   - Throws `failed-precondition` error with clear message

2. **`apps/web/src/lib/api.ts`**
   - Added finalized poll check in `openTodayPollFromSettings`
   - Throws error with user-friendly message

3. **`apps/web/src/pages/Manager.tsx`**
   - Added `errorMsg` state
   - Added try-catch in `openToday()` and `quickPoll()`
   - Added error message UI component

---

## Testing Checklist

### Test 1: Normal Day (Not Finalized)
1. Today has no polls OR has unfinalized polls
2. Click "Open today's poll"
3. ✅ Poll opens successfully
4. ✅ No error shown

### Test 2: Finalized Day
1. Finalize today's poll (delivered + finalize payments)
2. Go to Manager page
3. Click "Open today's poll"
4. ✅ Error shown: "Today's poll is already finalized..."
5. ✅ No new poll created
6. ✅ Error message displayed in red box

### Test 3: Quick Poll After Finalization
1. Day is finalized
2. Click "Start quick 30 min poll"
3. ✅ Same error shown (finalization check applies to all poll types)

---

## Build Status

- ✅ Functions build successful (`npm run build`)
- ✅ No TypeScript errors in Manager.tsx
- ✅ No TypeScript errors in api.ts
- ✅ No TypeScript errors in index.ts
- ✅ All functionality preserved

---

## Status: ✅ FIXED

**Problem**: Managers could create extra polls after day was finalized, causing confusion

**Solution**: Added validation at backend + frontend to prevent creating polls once day is finalized

**Result**: Clear error message shown to managers, no confusing extra polls created

**Ready for testing!** 🚀
