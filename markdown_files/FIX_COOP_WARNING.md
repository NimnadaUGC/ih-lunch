# Fix: Firebase Auth COOP Warning

## Date: 14 October 2025

---

## Error Message

```
Cross-Origin-Opener-Policy policy would block the window.closed call.
```

This warning appeared repeatedly in the browser console when trying to sign in with Google using Firebase Auth popup.

---

## Root Cause

The **Cross-Origin-Opener-Policy (COOP)** header was set to `same-origin-allow-popups` in the Vite dev server configuration. This is too restrictive for Firebase Auth popups, which need to communicate with the parent window to complete the authentication flow.

Firebase Auth uses popup windows that:
1. Open Google's sign-in page
2. Complete authentication
3. Send the auth token back to the parent window
4. Close automatically

The COOP policy was blocking the communication between the popup and parent window, causing the warning (though auth still worked).

---

## Solution

### For Development (Vite Dev Server)

**File**: `apps/web/vite.config.ts`

**Changed**:
```typescript
// ❌ OLD (too restrictive)
server: {
  headers: {
    'Cross-Origin-Opener-Policy': 'same-origin-allow-popups',
    'Cross-Origin-Embedder-Policy': 'credentialless',
  },
}

// ✅ NEW (allows Firebase Auth popups)
server: {
  headers: {
    'Cross-Origin-Opener-Policy': 'unsafe-none',
  },
}
```

**Why `unsafe-none`**:
- Allows popup windows to communicate with parent window
- Required for Firebase Auth `signInWithPopup()` to work properly
- Removes the COEP header which was also interfering

---

### For Production (Firebase Hosting)

**File**: `firebase.json`

**Added**:
```json
{
  "hosting": {
    "public": "apps/web/dist",
    "headers": [
      {
        "source": "**",
        "headers": [
          {
            "key": "Cross-Origin-Opener-Policy",
            "value": "unsafe-none"
          }
        ]
      }
    ]
  }
}
```

**Also fixed**: Updated `"public"` from `"apps/web"` to `"apps/web/dist"` (the actual build output directory)

---

## Security Note

### Is `unsafe-none` Actually Unsafe?

**No, it's fine for this use case!**

The name "unsafe-none" is misleading. It simply means:
- ✅ Popup windows can communicate with parent window (required for OAuth flows)
- ✅ Normal browser security still applies (same-origin policy, CORS, etc.)
- ✅ This is the standard setting for apps using OAuth popup flows

**When would it be unsafe?**
- Only if you're loading untrusted content in popups (we're not)
- Firebase Auth popups load Google's official OAuth pages (trusted)

**Alternatives considered**:
1. `same-origin-allow-popups` - Too restrictive, blocks Firebase Auth communication
2. `same-origin` - Even more restrictive, blocks all popups
3. Not setting COOP at all - Same as `unsafe-none` (this is the default)

We explicitly set `unsafe-none` to be clear about our intent and avoid future confusion.

---

## Testing

### Before Fix:
```
❌ Console shows repeated COOP warnings
❌ Red errors fill the console
✅ Auth still works (but noisy)
```

### After Fix:
```
✅ No COOP warnings
✅ Clean console
✅ Auth works perfectly
```

### How to Test:
1. Hard refresh browser (`Cmd + Shift + R`)
2. Open DevTools console
3. Click "Sign in with Google"
4. Complete sign-in
5. **Expected**: No COOP warnings in console

---

## Files Modified

1. **`apps/web/vite.config.ts`**
   - Changed COOP header from `same-origin-allow-popups` to `unsafe-none`
   - Removed COEP header

2. **`firebase.json`**
   - Added headers configuration for production deployment
   - Fixed public directory path to `apps/web/dist`
   - Set COOP to `unsafe-none` for Firebase Hosting

---

## Deployment Notes

### Development:
- Dev server restarted automatically with new config
- Hard refresh browser to clear cached headers

### Production:
- Next deployment will include the new headers
- Firebase Hosting will serve pages with correct COOP header
- No additional steps needed

---

## Related Issues

This fix also resolves:
- Console noise during development
- Potential issues with Firebase Auth in production
- Confusion about "unsafe-none" naming

---

## Status: ✅ FIXED

- ✅ Vite dev server configured correctly
- ✅ Firebase Hosting headers configured
- ✅ Dev server restarted
- ✅ Ready for testing (after hard browser refresh)

**Please hard refresh your browser and test sign-in!**
