import React, { useEffect, useState } from 'react';
import { collection, getDocs, orderBy, query, limit, where, startAfter } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Wallet, RefreshCcw } from 'lucide-react';
import { Segmented } from '../components/ui/Segmented';

interface Entry { id:string; date:string; type:'withdrawal'|'collection'; amount:number; note:string; createdAt:any; }

export const LedgerPage: React.FC = () => {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [cursor, setCursor] = useState<any>(null);
  const [typeFilter, setTypeFilter] = useState<'all'|'withdrawal'|'collection'>('all');
  const [balance, setBalance] = useState<number>(0);
  const [balanceLoading, setBalanceLoading] = useState<boolean>(true);
  const [fallbackFilterMode, setFallbackFilterMode] = useState<boolean>(false);
  const PAGE_SIZE = 10;

  const load = async () => {
    setLoading(true);
    try {
      setFallbackFilterMode(false);
      let qRef: any = collection(db, 'fund_ledger');
      if (typeFilter !== 'all') qRef = query(qRef, where('type', '==', typeFilter));
      // Order by date desc (string YYYY-MM-DD). Tie-breaker by doc id.
      qRef = query(qRef, orderBy('date','desc'), orderBy('__name__','desc'), limit(PAGE_SIZE));
      let snap;
      try {
        snap = await getDocs(qRef);
      } catch (e:any) {
        // Fallback: likely missing composite index for (where type==, orderBy createdAt).
        // Fetch a larger unfiltered slice and filter client-side. Disable pagination.
        const allQ = query(collection(db,'fund_ledger'), orderBy('date','desc'), orderBy('__name__','desc'), limit(PAGE_SIZE*3));
        const allSnap = await getDocs(allQ);
        const allEntries = allSnap.docs.map(d => ({ id: d.id, date: d.get('date'), type: d.get('type'), amount: d.get('amount'), note: d.get('note'), createdAt: d.get('createdAt') })) as Entry[];
        const filtered = typeFilter==='all' ? allEntries : allEntries.filter(x => x.type === typeFilter);
        setEntries(filtered.slice(0, PAGE_SIZE));
        setCursor(null);
        setFallbackFilterMode(typeFilter!=='all');
        return;
      }
      setEntries(snap.docs.map(d => ({ id: d.id, date: d.get('date'), type: d.get('type'), amount: d.get('amount'), note: d.get('note'), createdAt: d.get('createdAt') })) as Entry[]);
      setCursor(snap.docs.length === PAGE_SIZE ? (snap.docs[snap.docs.length - 1] || null) : null);
    } finally { setLoading(false); }
  };

  const loadMore = async () => {
    if (!cursor) return;
    if (fallbackFilterMode && typeFilter!=='all') return; // no pagination in fallback mode
    setLoadingMore(true);
    try {
  let qRef: any = collection(db, 'fund_ledger');
  if (typeFilter !== 'all') qRef = query(qRef, where('type', '==', typeFilter));
  qRef = query(qRef, orderBy('date','desc'), orderBy('__name__','desc'), startAfter(cursor), limit(PAGE_SIZE));
      const snap = await getDocs(qRef);
      setEntries(prev => [...prev, ...snap.docs.map(d => ({ id: d.id, date: d.get('date'), type: d.get('type'), amount: d.get('amount'), note: d.get('note'), createdAt: d.get('createdAt') })) as Entry[]]);
      setCursor(snap.docs.length === PAGE_SIZE ? (snap.docs[snap.docs.length - 1] || null) : null);
    } finally { setLoadingMore(false); }
  };

  useEffect(() => {
    // Reset state when filter changes to avoid mixing pages
    setEntries([]);
    setCursor(null);
    load();
  }, [typeFilter]);

  // Load true wallet balance from all ledger entries
  const loadBalance = async () => {
    setBalanceLoading(true);
    try {
  const snap = await getDocs(query(collection(db,'fund_ledger'), orderBy('date','desc'), orderBy('__name__','desc')));
      const tot = snap.docs.reduce((acc, d) => {
        const type = d.get('type');
        const amount = Number(d.get('amount') || 0);
        if (type === 'withdrawal') return acc - Math.abs(amount);
        return acc + (isNaN(amount) ? 0 : amount); // 'collection' can be negative (deficit)
      }, 0);
      setBalance(tot);
    } finally { setBalanceLoading(false); }
  };

  useEffect(() => { loadBalance(); }, []);

  const visibleEntries = entries; // entries already filtered server-side or in fallback

  // dev seed removed per request

  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold flex items-center gap-2"><Wallet className="h-5 w-5"/> Fund Ledger</h1>
        <div className="flex items-center gap-2">
          <button onClick={load} className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] rounded bg-white border"><RefreshCcw className="h-3.5 w-3.5"/> Refresh</button>
        </div>
      </div>

      <div className="rounded-xl border bg-white p-4 flex items-center">
        <div className="flex-1">
          <div className="text-[11px] text-slate-600">Available balance</div>
          <div className={`text-2xl font-bold ${balance>=0? 'text-emerald-700':'text-rose-700'}`}>{balanceLoading ? 'Calculating…' : (balance>=0? 'Rs '+balance : 'Rs -'+Math.abs(balance))}</div>
        </div>
        <div className="text-[11px] text-slate-500">Updated {new Date().toLocaleDateString()}</div>
      </div>

  <div className="flex gap-3 text-sm items-center">
        <label className="text-xs">Type:</label>
        <Segmented
          value={typeFilter}
          onChange={(v)=>setTypeFilter(v as any)}
          options={[
            { value:'all', label:'All' },
            { value:'collection', label:'Collections' },
            { value:'withdrawal', label:'Withdrawals' }
          ]}
        />
      </div>

      {fallbackFilterMode && typeFilter !== 'all' && (
        <div className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2">
          Running in fallback filter mode (missing Firestore composite index for this filter). Results are partial and pagination is disabled until the index is created.
        </div>
      )}

      {loading && <p className="text-sm">Loading…</p>}
      {!loading && entries.length===0 && <p className="text-sm text-slate-600">No entries.</p>}

      <ul className="space-y-2 text-sm">
  {visibleEntries.map(e => {
          const effective = e.type==='withdrawal' ? -Math.abs(e.amount) : Number(e.amount || 0);
          const isNeg = effective < 0;
          return (
          <li key={e.id} className="flex flex-col border rounded-lg px-3 py-2 bg-white">
            <div className="flex justify-between">
              <span className="font-medium">{new Date(e.date).toLocaleDateString(undefined,{ weekday:'short', day:'2-digit', month:'short', year:'numeric' })}</span>
              <span className={`text-xs px-2 py-0.5 rounded ${isNeg? 'bg-rose-100 text-rose-700':'bg-emerald-100 text-emerald-700'}`}>{e.type}</span>
            </div>
            <div className="flex justify-between mt-1">
              <span className="text-slate-600">{e.note}</span>
              <span className={isNeg? 'text-rose-600':'text-emerald-600'}>{isNeg? '-' : '+'}Rs {Math.abs(effective)}</span>
            </div>
          </li>
        );})}
      </ul>

      {cursor && (
        <div className="pt-2">
          <button disabled={loadingMore} onClick={loadMore} className="px-3 py-1.5 rounded bg-white border text-sm">
            {loadingMore? 'Loading…' : 'Load more'}
          </button>
        </div>
      )}
    </div>
  );
};

export default LedgerPage;