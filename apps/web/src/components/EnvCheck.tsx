import React, { useState } from 'react';

const REQUIRED = [
  'VITE_FIREBASE_API_KEY',
  'VITE_FIREBASE_AUTH_DOMAIN',
  'VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET',
  'VITE_FIREBASE_MESSAGING_SENDER_ID',
  'VITE_FIREBASE_APP_ID'
];

function isPlaceholder(v: string | undefined) {
  if (!v) return true;
  return /XXXX|YOUR_|REPLACE_ME/i.test(v);
}

export const EnvCheck: React.FC<{ dismissible?: boolean; alwaysShowDebug?: boolean }> = ({ dismissible=true, alwaysShowDebug=false }) => {
  const [hidden,setHidden] = useState(false);
  const missing = REQUIRED.filter(k => isPlaceholder((import.meta as any).env[k]));
  const vapid = (import.meta as any).env.VITE_FIREBASE_VAPID_KEY;
  const vapidBad = isPlaceholder(vapid) || (vapid && vapid.startsWith('1:') && vapid.split(':').length===3); // user sometimes pastes app id instead of VAPID key
  const showDump = alwaysShowDebug || (import.meta as any).env.VITE_DEBUG_ENV === '1';
  const usingEmulators = (import.meta as any).env.VITE_FIREBASE_EMULATORS === '1';
  if (hidden) return null;
  if (missing.length === 0 && !vapidBad && !showDump) return null; // nothing to show
  return (
    <div className="relative bg-rose-50 border border-rose-300 text-rose-800 p-4 text-xs space-y-2">
      <p className="font-semibold flex items-center gap-2">Environment Configuration Issue {dismissible && <button onClick={()=>setHidden(true)} className="ml-auto text-[10px] px-2 py-0.5 rounded bg-rose-200 hover:bg-rose-300">Dismiss</button>}</p>
      {missing.length>0 && <p>Missing / placeholder vars: <code>{missing.join(', ')}</code></p>}
      {vapidBad && <p>VAPID key looks invalid. Generate a Web Push certificate in Firebase Console → Cloud Messaging → Web Push and place its public key in <code>VITE_FIREBASE_VAPID_KEY</code>.</p>}
      {usingEmulators && <p className="text-amber-700 bg-amber-50 border border-amber-300 p-2 rounded">⚠️ Using Firebase Emulators (VITE_FIREBASE_EMULATORS=1). Some features like external image URLs may fail. For production, remove emulator flags.</p>}
      {showDump && <pre className="whitespace-pre-wrap text-[10px] bg-white/50 p-2 rounded border border-rose-200">{JSON.stringify(Object.fromEntries(REQUIRED.map(k=>[k,(import.meta as any).env[k]]).concat([["VITE_FIREBASE_VAPID_KEY", vapid], ["VITE_FIREBASE_EMULATORS", usingEmulators ? '1' : '0']])), null, 2)}</pre>}
      <p>Fix your <code>.env.local</code>, restart <code>npm run dev</code>, then refresh.</p>
    </div>
  );
};

export default EnvCheck;