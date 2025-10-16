import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, updateDoc, doc, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { functionsClient, auth } from '../lib/firebase';
// Removed Card wrappers to match Shops layout
import { Users2, Search, Shield, Settings2, ArrowDown } from 'lucide-react';

interface UDoc { id:string; email:string; displayName?:string; role?:string; }

export const AdminUsers: React.FC = () => {
  const [users,setUsers] = useState<UDoc[]>([]);
  const [loading,setLoading] = useState(true);
  const [msg,setMsg] = useState('');
  const [query,setQuery] = useState('');
  const [selected, setSelected] = useState<UDoc|null>(null);
  const load = async () => {
    setLoading(true);
    const snap = await getDocs(collection(db,'users'));
    setUsers(snap.docs.map(d => ({ id:d.id, email:(d.get('email')||''), displayName:d.get('displayName'), role:d.get('role')})));
    setLoading(false);
  };
  useEffect(()=>{ load(); },[]);
  const filtered = useMemo(()=> {
    const q = query.toLowerCase();
    if (!q) return users;
    return users.filter(u =>
      (u.email||'').toLowerCase().includes(q) || (u.displayName||'').toLowerCase().includes(q)
    );
  }, [users, query]);
  const updateRole = async (u:UDoc, newRole:string) => {
    try {
  // Use shared functions client with region to avoid CORS from wrong origin
  const fn = httpsCallable(functionsClient, 'setUserRole');
      await fn({ uid: u.id, newRole });
      setMsg(`Updated ${u.email} → ${newRole}`);
      // optimistic local update
      setUsers(prev => prev.map(x => x.id===u.id ? { ...x, role: newRole } : x));
      setSelected(sel => sel && sel.id===u.id ? { ...sel, role: newRole } : sel);
      await load();
      setTimeout(()=> setMsg(''), 2000);
    } catch (e:any) {
      const m = (e?.message||e?.code||'').toString();
      // If the UID doesn't exist in Auth (e.g., manually added user doc), fall back to updating Firestore only
      if (/user-not-found|auth\/user-not-found|No user record|invalid.*uid/i.test(m)) {
        try {
          await updateDoc(doc(db,'users',u.id), { role: newRole });
          // best-effort local audit since callable couldn't set claims
          try { await addDoc(collection(db,'audit_logs'), { type:'role_change', targetUid: u.id, newRole, by: auth.currentUser?.uid || null, at: serverTimestamp(), note:'no-auth-user (client)' }); } catch {}
          setUsers(prev => prev.map(x => x.id===u.id ? { ...x, role: newRole } : x));
          setSelected(sel => sel && sel.id===u.id ? { ...sel, role: newRole } : sel);
          setMsg('No Auth account for this UID. Updated role in Firestore only.');
          setTimeout(()=> setMsg(''), 2500);
          return;
        } catch (w:any) {
          setMsg('Update failed (no auth user and DB update failed): '+(w?.message||w?.code||'unknown'));
          return;
        }
      }
      setMsg('Update failed: '+ m);
    }
  };
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-lg tracking-tight flex items-center gap-2"><Users2 className="h-5 w-5"/> Users & Roles</h3>
        <div />
      </div>

      <div>
        <div className="relative inline-block">
          <Search className="h-4 w-4 text-slate-500 absolute left-2 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search by email or name" className="pl-8 pr-3 h-9 rounded border border-slate-300 text-sm bg-white" />
        </div>
      </div>

      {!loading && filtered.length===0 && <p className="text-xs">No users match your search.</p>}

      {!loading && filtered.length>0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map(u => (
            <button key={u.id} onClick={()=>setSelected(u)} className="text-left card p-4 tap">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="font-semibold truncate" title={u.displayName||u.email}>{u.displayName || u.email.split('@')[0]}</div>
                  <div className="text-[11px] text-slate-500 mt-0.5 truncate" title={u.email}>{u.email}</div>
                </div>
                <span className={`px-2 py-0.5 rounded text-[10px] ${u.role==='admin' ? 'bg-indigo-100 text-indigo-700' : u.role==='manager' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}`}>{u.role||'user'}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center" onClick={()=>setSelected(null)}>
          <div className="bg-white rounded-t-2xl sm:rounded-2xl w-full max-w-lg p-4" onClick={e=>e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold text-lg break-words">{selected.displayName || selected.email.split('@')[0]}</div>
                <div className="text-[12px] text-slate-500 mt-0.5 break-words">{selected.email}</div>
              </div>
              <span className={`px-2 py-0.5 rounded text-[11px] ${selected.role==='admin' ? 'bg-indigo-100 text-indigo-700' : selected.role==='manager' ? 'bg-emerald-100 text-emerald-700' : 'bg-slate-200 text-slate-700'}`}>{selected.role||'user'}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {selected.role==='admin' ? (
                <button onClick={()=>updateRole(selected,'user')} className="px-2.5 py-1 text-sm rounded bg-rose-100 text-rose-700 inline-flex items-center gap-1"><ArrowDown className="h-3 w-3"/> Demote to User</button>
              ) : selected.role==='manager' ? (
                <>
                  <button onClick={()=>updateRole(selected,'admin')} className="px-2.5 py-1 text-sm rounded bg-indigo-600 text-white inline-flex items-center gap-1"><Shield className="h-3 w-3"/> Promote to Admin</button>
                  <button onClick={()=>updateRole(selected,'user')} className="px-2.5 py-1 text-sm rounded bg-rose-100 text-rose-700 inline-flex items-center gap-1"><ArrowDown className="h-3 w-3"/> Demote to User</button>
                </>
              ) : (
                <>
                  <button onClick={()=>updateRole(selected,'admin')} className="px-2.5 py-1 text-sm rounded bg-indigo-600 text-white inline-flex items-center gap-1"><Shield className="h-3 w-3"/> Promote to Admin</button>
                  <button onClick={()=>updateRole(selected,'manager')} className="px-2.5 py-1 text-sm rounded bg-emerald-600 text-white inline-flex items-center gap-1"><Settings2 className="h-3 w-3"/> Promote to Manager</button>
                </>
              )}
            </div>
            <div className="mt-4">
              <button onClick={()=>setSelected(null)} className="w-full px-4 py-2 rounded bg-slate-900 text-white">Close</button>
            </div>
          </div>
        </div>
      )}

      {msg && <p className="text-[11px] text-emerald-700">{msg}</p>}
      <p className="text-[10px] text-slate-400">Role changes apply immediately to security rules; user must reauth to refresh claims.</p>
    </div>
  );
};

export default AdminUsers;