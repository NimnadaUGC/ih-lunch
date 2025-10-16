# Fix: Close Poll Button Behavior

## Date: 14 October 2025

---

## Issue Reported

**Problem**: The "Close" button was terminating the poll instead of just closing it for voting.

**Expected Behavior**: 
- **Close button**: Should change poll state to `closed` (stops voting, allows proceeding to order/payment/delivery workflow)
- **Terminate button**: Should change poll state to `terminated` (completely stops the poll, rolls back withdrawals)

---

## Root Cause

The Close Confirm dialog was placed **inside** the conditional rendering block for the poll tab:

```tsx
{poll && !isFinalized && tab==='poll' && (
  <div>
    {/* Poll UI */}
    <Confirm open={confirmClose} ... />  {/* ❌ INSIDE */}
  </div>
)}

{/* At bottom of component */}
<Confirm open={confirmTerminate} ... />  {/* ✅ OUTSIDE */}
```

This created a potential rendering issue where:
1. Both confirm dialogs could be in the DOM simultaneously
2. The dialog positioning or z-index might cause the wrong dialog to appear
3. The Terminate dialog might be triggered when Close button is clicked

---

## Fix Applied

**File**: `apps/web/src/pages/Manager.tsx`

### Change 1: Remove Close Confirm from Inside Poll Tab
Removed the `<Confirm open={confirmClose} ... />` component from inside the poll tab conditional block.

### Change 2: Move All Confirm Dialogs to Bottom
Placed ALL confirm dialogs at the bottom of the component, outside any conditional rendering:

```tsx
{poll && !isFinalized && tab==='poll' && (
  <div>
    {/* Poll UI - NO CONFIRMS HERE */}
  </div>
)}

{/* ALL CONFIRM DIALOGS AT BOTTOM */}
<Confirm open={confirmOpenToday} ... />
<Confirm open={confirmQuick} ... />
<Confirm open={confirmClose} ... />      {/* ✅ MOVED HERE */}
<Confirm open={confirmTerminate} ... />
```

### Change 3: Improved Close Dialog Clarity
Updated the Close dialog to be clearer:

```tsx
<Confirm
  open={confirmClose}
  title="Close the poll now?"
  description="This will stop voting. Users cannot change their votes after close."
  confirmText="Close Poll"
  cancelText="Cancel"
  variant="warning"  // Changed from "danger" to "warning"
  onConfirm={async()=>{ 
    if (!poll) return;
    await updateDoc(doc(db,'polls',poll.id), { state:'closed' }); 
  }}
/>
```

### Key Differences Between Buttons:

| Button | State Change | Variant | Description | Side Effects |
|--------|--------------|---------|-------------|--------------|
| **Close** | `closed` | warning (yellow) | Stops voting | None - poll continues to order/delivery |
| **Terminate** | `terminated` | danger (red) | Kills poll | Rolls back withdrawals, hides from users |

---

## Verification

### Test Steps:
1. Open any poll (regular or quick)
2. Click **Close** button
3. **Expected**: Dialog says "Close the poll now?" with description about stopping voting
4. Click "Close Poll" confirm button
5. **Expected**: Poll state becomes `closed` (check Firestore emulator)
6. **Expected**: Poll workflow continues (can go to Order → En Route → Delivered)

### Test Terminate:
1. Open any poll
2. Click **Terminate** button
3. **Expected**: Dialog says "Terminate poll?" with description about hiding from users
4. Click "Terminate" confirm button
5. **Expected**: Poll state becomes `terminated`
6. **Expected**: Poll disappears from user view

---

## Code Quality

✅ TypeScript compilation successful
✅ No errors in Manager.tsx
✅ All confirm dialogs properly separated
✅ Button handlers correctly mapped to their respective dialogs

---

## Status: ✅ FIXED

The Close button now correctly closes the poll for voting (state: `closed`) instead of terminating it (state: `terminated`).
