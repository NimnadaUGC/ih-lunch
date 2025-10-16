import React, { useEffect, useMemo, useState } from 'react';
import { collection, getDocs, orderBy, query, limit, startAfter, where } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { History as HistoryIcon, RefreshCcw } from 'lucide-react';

interface CategoryStats { people:number; packets:number; collected:number; cost:number; }
interface DayFunds {
  id: string;
  date: string;
  poolDelta: number;
  shopId: string;
  // legacy fields (fallbacks)
  packets?: number;
  cost?: number;
  collection?: number;
  // new schema
  costTotal?: number;
  collectedTotal?: number;
  categoryBreakdown?: { shared?: Record<string, CategoryStats>; single?: Record<string, CategoryStats> };
  pollId?: string;
  quick?: boolean;
}

export const HistoryPage: React.FC = () => {
  const [days, setDays] = useState<DayFunds[]>([]);
  const [loading, setLoading] = useState(true);
  const [shops, setShops] = useState<Record<string,string>>({});
  const [cursor, setCursor] = useState<any>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [noPollToday, setNoPollToday] = useState<boolean | null>(null);

  const PAGE_SIZE_INITIAL = 5;
  const PAGE_SIZE_MORE = 10;
  const load = async () => {
    setLoading(true);
    try {
      const qRef = query(collection(db,'funds'), orderBy('date','desc'), limit(PAGE_SIZE_INITIAL));
      const snap = await getDocs(qRef);
      const raw = snap.docs.map(d => ({
        id: d.id,
        date: d.get('date'),
        poolDelta: d.get('poolDelta'),
        shopId: d.get('shopId'),
        packets: d.get('packets'), // legacy fallback
        cost: d.get('cost'), // legacy fallback
        collection: d.get('collection'), // legacy fallback
        costTotal: d.get('costTotal'),
        collectedTotal: d.get('collectedTotal'),
        categoryBreakdown: d.get('categoryBreakdown'),
        pollId: d.get('pollId'),
        quick: d.get('quick')
      }));
      // Keep flat list; render grouping in UI. Sort by date desc and canonical-first within each date.
      const sorted = raw.sort((a,b)=> a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id===a.date? -1:1));
      setDays(sorted);
      setCursor(snap.docs.length === PAGE_SIZE_INITIAL ? (snap.docs[snap.docs.length-1] || null) : null);
    } finally { setLoading(false); }
  };

  useEffect(() => {
    (async () => {
      // shops map (for names)
      try {
        const sSnap = await getDocs(collection(db,'shops'));
        const map: Record<string,string> = {};
        sSnap.forEach(s => { map[s.id] = s.get('name') || s.id; });
        setShops(map);
      } catch { /* ignore */ }
      // today poll existence (for callout)
      try {
        const today = new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Colombo' });
        const pSnap = await getDocs(query(collection(db,'polls'), where('date','==', today)));
        setNoPollToday(pSnap.empty);
      } catch { setNoPollToday(null); }
      await load();
    })();
  }, []);

  // Removed seed helper for production

  const loadMore = async () => {
    if (!cursor) return;
    setLoadingMore(true);
    try {
      const qRef = query(collection(db,'funds'), orderBy('date','desc'), startAfter(cursor), limit(PAGE_SIZE_MORE));
      const snap = await getDocs(qRef);
      setDays(prev => {
        const combined = [...prev];
        snap.docs.forEach(d => {
          const r: DayFunds = {
            id: d.id,
            date: d.get('date'),
            poolDelta: d.get('poolDelta'),
            shopId: d.get('shopId'),
            packets: d.get('packets'),
            cost: d.get('cost'),
            collection: d.get('collection'),
            costTotal: d.get('costTotal'),
            collectedTotal: d.get('collectedTotal'),
            categoryBreakdown: d.get('categoryBreakdown'),
            pollId: d.get('pollId'),
            quick: d.get('quick')
          };
          if (!combined.find(x => x.id === r.id)) combined.push(r);
        });
        return combined.sort((a,b)=> a.date < b.date ? 1 : a.date > b.date ? -1 : (a.id===a.date? -1:1));
      });
      setCursor(snap.docs.length === PAGE_SIZE_MORE ? (snap.docs[snap.docs.length-1] || null) : null);
    } finally { setLoadingMore(false); }
  };

  const formatRs = (n?: number) => (typeof n === 'number' && !isNaN(n) ? `Rs ${n}` : '-');
  const packetsFromBreakdown = (d: DayFunds): number | undefined => {
    const bd = d.categoryBreakdown;
    if (!bd) return d.packets;
    let total = 0;
    if (bd.shared) for (const k of Object.keys(bd.shared)) total += Number(bd.shared[k]?.packets || 0);
    if (bd.single) for (const k of Object.keys(bd.single)) total += Number(bd.single[k]?.packets || 0);
    return total || d.packets;
  };

  // Group by date for display: { date -> [canonical first, then others] }
  const grouped = useMemo(() => {
    const map: Record<string, DayFunds[]> = {};
    for (const d of days) {
      if (!d?.date) continue;
      if (!map[d.date]) map[d.date] = [];
      map[d.date].push(d);
    }
    // sort each group: canonical first, then quick, then others by id
    const sortGroup = (arr: DayFunds[]) => arr.slice().sort((a,b) => {
      const aCanon = a.id === a.date ? 1 : 0;
      const bCanon = b.id === b.date ? 1 : 0;
      if (aCanon !== bCanon) return bCanon - aCanon; // canonical first
      const aQuick = a.quick ? 1 : 0; const bQuick = b.quick ? 1 : 0;
      if (aQuick !== bQuick) return bQuick - aQuick; // quick next
      return a.id.localeCompare(b.id);
    });
    // produce an ordered list of dates (desc)
    const dates = Object.keys(map).sort((a,b) => a < b ? 1 : a > b ? -1 : 0);
    return dates.map(date => ({ date, entries: sortGroup(map[date]) }));
  }, [days]);
  return (
    <div className="p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-semibold flex items-center gap-2"><HistoryIcon className="h-5 w-5"/> History</h1>
        <div className="flex items-center gap-2">
          <button onClick={load} className="inline-flex items-center gap-1 px-2.5 py-1 text-[12px] rounded bg-white border"><RefreshCcw className="h-3.5 w-3.5"/> Refresh</button>
        </div>
      </div>
      {noPollToday === true && (
        <div className="text-[12px] px-3 py-2 rounded border bg-amber-50 text-amber-800">
          No poll yet today.
        </div>
      )}
      {loading && <p className="text-sm">Loading…</p>}
      {!loading && days.length===0 && <p className="text-sm text-slate-600">No history yet.</p>}
      <div className="space-y-4 text-sm">
        {grouped.map(g => (
          <section key={g.date} className="space-y-2">
            <div className="flex items-center justify-between">
              <h2 className="text-[13px] font-semibold text-slate-700">
                {new Date(g.date).toLocaleDateString(undefined,{weekday:'short', day:'2-digit', month:'short', year:'numeric'})}
              </h2>
              {g.entries.length>1 && (
                <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-50 border text-slate-600">{g.entries.length} polls</span>
              )}
            </div>
            <ul className="space-y-2">
              {g.entries.map(d => { const secondary = d.id !== d.date; return (
                <li key={d.id} className="border rounded-lg p-3 bg-white">
                  <div className="flex items-center">
                    <div className="flex-1">
                      <div className="font-medium flex items-center gap-2">
                        {secondary ? <span className="text-[11px] text-slate-600">Poll</span> : <span className="text-[11px] text-slate-600">Primary</span>}
                        {d.quick && <span className="text-[10px] px-1.5 py-0.5 rounded bg-indigo-100 text-indigo-700 border border-indigo-200">Quick</span>}
                        {secondary && !d.quick && <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 border border-slate-200">Extra Poll</span>}
                      </div>
                      <div className="text-[11px] text-slate-600">shop: {shops[d.shopId] || d.shopId || '-'}</div>
                    </div>
                    <span className={`text-xs px-2 py-0.5 rounded ${d.poolDelta>=0? 'bg-emerald-100 text-emerald-700':'bg-rose-100 text-rose-700'}`}>{d.poolDelta>=0? '+'+d.poolDelta:d.poolDelta}</span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 mt-2 text-center">
                    <div className="rounded bg-slate-50 p-2">
                      <div className="text-[11px] text-slate-600">Packets</div>
                      <div className="font-semibold">{packetsFromBreakdown(d) ?? '-'}</div>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <div className="text-[11px] text-slate-600">Cost</div>
                      <div className="font-semibold">{formatRs(d.costTotal ?? d.cost)}</div>
                    </div>
                    <div className="rounded bg-slate-50 p-2">
                      <div className="text-[11px] text-slate-600">Collection</div>
                      <div className="font-semibold">{formatRs(d.collectedTotal ?? d.collection)}</div>
                    </div>
                  </div>
                </li>
              );})}
            </ul>
          </section>
        ))}
      </div>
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