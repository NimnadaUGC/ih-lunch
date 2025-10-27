import React, { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, limit, orderBy, query } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../lib/firebase';
import { Card } from './ui/Card';

interface Entry { amount:number; type:'collection'|'withdrawal'; note?:string; date?:string; }

export const LedgerSummary: React.FC = () => {
  const [balance, setBalance] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const [recent, setRecent] = useState<Entry[]>([]);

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

  const formatted = loading ? 'Calculating…' : (balance>=0 ? 'Rs. '+balance : 'Rs. -'+Math.abs(balance));

  return (
    <Card className="flex items-center gap-3">
      <div className="flex-1">
        <p className="text-sm font-semibold text-white">Ledger</p>
        <p className="text-[11px] text-slate-300/80">Available balance</p>
        <p className={`text-lg font-bold ${balance>=0? 'text-emerald-200':'text-rose-200'}`}>{formatted}</p>
      </div>
      <Link
        to="/ledger"
        className="inline-flex items-center justify-center rounded-full border border-emerald-400/40 bg-emerald-500/20 px-4 py-1.5 text-[12px] font-medium text-emerald-100 transition duration-200 ease-liquid hover:bg-emerald-400/25 tap"
      >
        Open
      </Link>
    </Card>
  );
};

export default LedgerSummary;
