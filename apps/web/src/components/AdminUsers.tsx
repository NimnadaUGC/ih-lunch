import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, updateDoc, doc, addDoc, serverTimestamp } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { httpsCallable } from 'firebase/functions';
import { functionsClient, auth } from '../lib/firebase';
// Removed Card wrappers to match Shops layout
import { Users2, Search, Shield, Settings2, ArrowDown } from 'lucide-react';
import Input from './ui/Input';
import { Button } from './ui/Button';

interface UDoc { id:string; email:string; displayName?:string; role?:string; }

export const AdminUsers: React.FC = () => {
  const [users,setUsers] = useState<UDoc[]>([]);
  const [loading,setLoading] = useState(true);
  const [msg,setMsg] = useState('');
  const [query,setQuery] = useState('');
  const [selected, setSelected] = useState<UDoc|null>(null);
  useEffect(() => {
    const body = document.body;
    const active = !!selected;
    if (active) {
      const current = Number(body.dataset.modalCount || '0');
      const next = current + 1;
      body.dataset.modalCount = String(next);
      body.classList.add('modal-open');
    }
    return () => {
      if (!selected) return;
      const current = Number(document.body.dataset.modalCount || '0');
      const next = Math.max(0, current - 1);
      document.body.dataset.modalCount = String(next);
      if (next === 0) document.body.classList.remove('modal-open');
    };
  }, [selected]);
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
    <div className="space-y-5">
      <div className="glass-panel glass-tone-slate p-5 flex items-center justify-between">
        <h3 className="font-semibold text-lg tracking-tight flex items-center gap-2 text-white"><Users2 className="h-5 w-5"/> Users & Roles</h3>
      </div>

      <div className="glass-panel-soft glass-tone-slate px-4 py-3">
        <Input
          left={<Search className="h-4 w-4 text-slate-200/80" />}
          value={query}
          onChange={e=>setQuery(e.target.value)}
          placeholder="Search by email or name"
        />
      </div>

      {!loading && filtered.length===0 && <p className="text-xs text-slate-200/70">No users match your search.</p>}

      {!loading && filtered.length>0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {filtered.map(u => (
            <button key={u.id} onClick={()=>setSelected(u)} className="text-left glass-panel-soft glass-tone-slate p-4 tap">
              <div className="flex items-start justify-between">
                <div className="min-w-0">
                  <div className="font-semibold truncate text-white" title={u.displayName||u.email}>{u.displayName || u.email.split('@')[0]}</div>
                  <div className="text-[11px] text-slate-300/70 mt-0.5 truncate" title={u.email}>{u.email}</div>
                </div>
                <span className={`glass-chip glass-chip-on-dark text-[10px] ${u.role==='admin' ? 'border-indigo-300/60 text-indigo-100 bg-indigo-500/20' : u.role==='manager' ? 'border-emerald-300/60 text-emerald-100 bg-emerald-500/20' : 'border-white/25 text-slate-200/80 bg-white/10'}`}>{u.role||'user'}</span>
              </div>
            </button>
          ))}
        </div>
      )}

      {/* Modal */}
      {selected && (
        <div className="modal-overlay" onClick={()=>setSelected(null)}>
          <div className="glass-panel glass-tone-slate w-full max-w-lg p-5" onClick={e=>e.stopPropagation()}>
            <div className="flex items-start justify-between">
              <div>
                <div className="font-semibold text-lg break-words text-white">{selected.displayName || selected.email.split('@')[0]}</div>
                <div className="text-[12px] text-slate-200/75 mt-0.5 break-words">{selected.email}</div>
              </div>
              <span className={`glass-chip glass-chip-on-dark text-[11px] ${selected.role==='admin' ? 'border-indigo-300/60 text-indigo-100 bg-indigo-500/20' : selected.role==='manager' ? 'border-emerald-300/60 text-emerald-100 bg-emerald-500/20' : 'border-white/25 text-slate-200/80 bg-white/10'}`}>{selected.role||'user'}</span>
            </div>
            <div className="mt-3 flex flex-wrap gap-2">
              {selected.role==='admin' ? (
                <Button size="sm" variant="warning" onClick={()=>updateRole(selected,'user')} iconLeft={<ArrowDown className="h-3 w-3"/>}>Demote to User</Button>
              ) : selected.role==='manager' ? (
                <>
                  <Button size="sm" variant="secondary" onClick={()=>updateRole(selected,'admin')} iconLeft={<Shield className="h-3 w-3"/>}>Promote to Admin</Button>
                  <Button size="sm" variant="warning" onClick={()=>updateRole(selected,'user')} iconLeft={<ArrowDown className="h-3 w-3"/>}>Demote to User</Button>
                </>
              ) : (
                <>
                  <Button size="sm" variant="secondary" onClick={()=>updateRole(selected,'admin')} iconLeft={<Shield className="h-3 w-3"/>}>Promote to Admin</Button>
                  <Button size="sm" variant="primary" onClick={()=>updateRole(selected,'manager')} iconLeft={<Settings2 className="h-3 w-3"/>}>Promote to Manager</Button>
                </>
              )}
            </div>
            <div className="mt-4">
              <Button onClick={()=>setSelected(null)} full variant="secondary">Close</Button>
            </div>
          </div>
        </div>
      )}

      {msg && <div className="glass-chip glass-chip-on-dark text-[11px]">{msg}</div>}
      <p className="text-[10px] text-slate-300/70">Role changes apply immediately to security rules; user must reauth to refresh claims.</p>
    </div>
  );
};

export default AdminUsers;
