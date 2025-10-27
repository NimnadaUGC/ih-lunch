import React, { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, limit } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { ListChecks, FileText, RefreshCcw } from 'lucide-react';

interface Audit { id:string; type:string; newRole?:string; targetUid?:string; by?:string; at?:any; note?:string; shopId?:string; state?:string; field?:string; from?:any; to?:any; }

export const AdminAudit: React.FC = () => {
  const [logs,setLogs] = useState<Audit[]>([]);
  const [loading,setLoading] = useState(true);

  const load = async () => {
    setLoading(true);
    try {
      const qRef = query(collection(db,'audit_logs'), orderBy('at','desc'), limit(25));
      const snap = await getDocs(qRef);
      setLogs(snap.docs.map(d => ({ id:d.id, ...d.data() as any })));
    } finally { setLoading(false); }
  };

  useEffect(()=>{ load(); },[]);

  const timeAgo = (ts:any) => {
    try {
      const ms = ts?.toMillis ? ts.toMillis() : (typeof ts==='number' ? ts : Date.parse(ts));
      if (!ms) return '';
      const diff = Date.now() - ms;
      const mins = Math.floor(diff/60000);
      if (mins < 1) return 'just now';
      if (mins < 60) return `${mins}m ago`;
      const hrs = Math.floor(mins/60);
      if (hrs < 24) return `${hrs}h ago`;
      const days = Math.floor(hrs/24);
      return `${days}d ago`;
    } catch { return ''; }
  };

  const rowIcon = <FileText className="h-4 w-4 text-slate-500"/>;

  const describe = (l:Audit) => {
    if (l.type==='role_change') return `Role → ${l.newRole} for ${l.targetUid}`;
    if (l.type==='settings_update') return `Settings: ${l.field} ${l.from!==undefined?`'${l.from}'`:''} → ${l.to!==undefined?`'${l.to}'`:''}`;
    if (l.type==='shop_update') return `Shop ${l.shopId} ${l.note||''}`;
    if (l.type==='poll_state') return `Poll state → ${l.state}`;
    return l.note || l.type;
  };

  return (
    <div className="space-y-5 mt-6">
      <div className="glass-panel glass-tone-slate p-5 flex items-center justify-between">
        <h3 className="font-semibold text-lg tracking-tight flex items-center gap-2 text-white"><ListChecks className="h-5 w-5"/> Audit Logs</h3>
        <div className="flex items-center gap-2">
          <button onClick={load} className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] glass-chip glass-chip-on-dark border-white/30 text-slate-200/80 bg-white/10"><RefreshCcw className="h-3.5 w-3.5"/> Refresh</button>
        </div>
      </div>

      {loading && <p className="text-sm text-slate-200/80">Loading…</p>}
      {!loading && logs.length===0 && <p className="text-sm text-slate-200/70">No logs.</p>}

      <ul className="text-[12px] space-y-2">
        {logs.map(l => (
          <li key={l.id} className="glass-panel-soft glass-tone-slate p-3">
            <div className="flex items-start justify-between gap-3 text-slate-200/80">
              <div className="flex items-start gap-2 min-w-0">
                {rowIcon}
                <div className="min-w-0">
                  <div className="font-medium text-white truncate" title={describe(l)}>{describe(l)}</div>
                  <div className="text-[11px] text-slate-300/70 truncate">by {l.by || 'system'}</div>
                </div>
              </div>
              <div className="text-[11px] text-slate-300/70 whitespace-nowrap">{timeAgo(l.at)}</div>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
};

export default AdminAudit;
