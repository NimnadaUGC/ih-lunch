import React, { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { Card } from './ui/Card';

interface Entry { amount:number; type:'collection'|'withdrawal'; note?:string; date?:string; }
interface DailyTotals { date: string; collection: number; withdrawal: number; }

export const LedgerSummary: React.FC = () => {
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [recent, setRecent] = useState<Entry[]>([]);
  const [series, setSeries] = useState<DailyTotals[]>([]);
  const [seriesLoading, setSeriesLoading] = useState<boolean>(true);

  const buildLastDays = (days: number) => {
    const tz = 'Asia/Colombo';
    const out: string[] = [];
    const now = new Date();
    for (let i = days - 1; i >= 0; i -= 1) {
      const day = new Date(now.getTime() - i * 24 * 60 * 60 * 1000);
      out.push(day.toLocaleDateString('en-CA', { timeZone: tz }));
    }
    return out;
  };

  useEffect(()=> { (async () => {
    setLoading(true);
    try {
      // Attempt to compute true balance from all entries (ordered for deterministic read)
      try {
        const allSnap = await getDocs(query(collection(db,'fund_ledger'), orderBy('date','desc'), orderBy('__name__','desc')));
        const total = allSnap.docs.reduce((acc, d) => {
          const type = d.get('type');
            const amount = Number(d.get('amount') || 0);
            if (type === 'withdrawal') return acc - Math.abs(amount);
            return acc + (isNaN(amount) ? 0 : amount);
        }, 0);
        setBalance(total);
      } catch (e) {
        // Fallback to aggregated pool doc if full scan fails (indexes / perms etc.)
        const pool = await getDoc(doc(db,'ops','pool'));
        const cur = pool.exists() ? (pool.data() as any).currentBalance : 0;
        setBalance(cur || 0);
      }
      // Fetch a few recent items for potential future context (not rendered yet, but cached)
      try {
        const snap = await getDocs(query(collection(db,'fund_ledger'), orderBy('date','desc'), limit(5)));
        setRecent(snap.docs.map(d => ({ amount:d.get('amount'), type:d.get('type'), note:d.get('note'), date:d.get('date') })) as Entry[]);
      } catch {/* ignore */}
    } finally { setLoading(false); }
  })(); }, []);

  useEffect(() => {
    (async () => {
      setSeriesLoading(true);
      try {
        const lastDays = buildLastDays(14);
        const startDate = lastDays[0];
        const snap = await getDocs(query(collection(db, 'fund_ledger'), orderBy('date', 'desc'), limit(200)));
        const totals = new Map<string, DailyTotals>();
        lastDays.forEach(date => totals.set(date, { date, collection: 0, withdrawal: 0 }));
        snap.docs.forEach(d => {
          const date = String(d.get('date') || '');
          if (!date || date < startDate || !totals.has(date)) return;
          const type = d.get('type');
          const amount = Math.abs(Number(d.get('amount') || 0));
          const row = totals.get(date)!;
          if (type === 'withdrawal') row.withdrawal += amount;
          else row.collection += amount;
        });
        setSeries(lastDays.map(date => totals.get(date)!));
      } catch {
        setSeries([]);
      } finally {
        setSeriesLoading(false);
      }
    })();
  }, []);

  const formatted = loading ? 'Calculating…' : (balance>=0 ? 'Rs. '+balance : 'Rs. -'+Math.abs(balance));

  const maxVal = Math.max(
    1,
    ...series.map(s => Math.max(s.collection, s.withdrawal))
  );

  return (
    <div className="space-y-3">
      <Card className="flex items-center gap-3">
        <div className="flex-1">
          <p className="text-sm font-semibold">Ledger</p>
          <p className="text-[11px] text-slate-500">Available balance</p>
          <p className={`text-lg font-bold ${balance>=0? 'text-emerald-700':'text-rose-700'}`}>{formatted}</p>
        </div>
        <a href="/ledger" className="px-3 py-1.5 rounded bg-emerald-600 text-white text-[12px]">Open</a>
      </Card>

      <Card>
        <div className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold">Last 14 days</p>
            <p className="text-[11px] text-slate-500">Collections vs withdrawals</p>
          </div>
          <div className="flex items-center gap-3 text-[11px] text-slate-500">
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-emerald-500" />Collection</span>
            <span className="inline-flex items-center gap-1"><span className="h-2 w-2 rounded-full bg-rose-500" />Withdrawal</span>
          </div>
        </div>

        {seriesLoading && (
          <div className="mt-3 text-[12px] text-slate-500">Loading chart…</div>
        )}

        {!seriesLoading && series.length > 0 && (
          <div className="mt-4">
            <div className="grid grid-cols-[repeat(14,minmax(0,1fr))] gap-2 items-end h-28">
              {series.map((day, idx) => {
                const collectionHeight = Math.max(2, Math.round((day.collection / maxVal) * 84));
                const withdrawalHeight = Math.max(2, Math.round((day.withdrawal / maxVal) * 84));
                return (
                  <div key={`${day.date}-${idx}`} className="flex flex-col items-center gap-1">
                    <div className="flex items-end gap-1">
                      <div className="w-2.5 rounded bg-emerald-500" style={{ height: `${collectionHeight}px` }} />
                      <div className="w-2.5 rounded bg-rose-500" style={{ height: `${withdrawalHeight}px` }} />
                    </div>
                    <div className="text-[9px] text-slate-400">
                      {new Date(`${day.date}T00:00:00`).toLocaleDateString(undefined, { day: '2-digit' })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {!seriesLoading && series.length === 0 && (
          <div className="mt-3 text-[12px] text-slate-500">No ledger data for the last two weeks.</div>
        )}
      </Card>
    </div>
  );
};

export default LedgerSummary;
