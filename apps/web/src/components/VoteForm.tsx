import React, { useState, useEffect } from 'react';
import { castVote, listenShop, clearVote } from '../lib/api';
import { doc, getDoc, onSnapshot } from 'firebase/firestore';
import { db as dbClient, auth } from '../lib/firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';
import Segmented from './ui/Segmented';
import Field from './ui/Field';
import Select from './ui/Select'; // existing select used elsewhere (keep for future maybe)
import DropdownSelect from './ui/DropdownSelect';
import { useMemo } from 'react';
import Confirm from './ui/Confirm';

export const VoteForm: React.FC<{ pollId: string; shopId?: string }> = ({ pollId, shopId }) => {
  const [choice, setChoice] = useState<'brought'|'shared'|'single'>('brought');
  const [category, setCategory] = useState<string>('');
  const [cats, setCats] = useState<string[]>([]);
  const [quantity, setQuantity] = useState<number>(1);
  const [shop, setShop] = useState<any>(null);
  const [pollDefaultCat, setPollDefaultCat] = useState<string | null>(null);
  useEffect(() => {
    let activeShopId = shopId;
    let unsub: null | (()=>void) = null;
    (async () => {
      try {
        // load poll defaultCategory to take precedence
        try {
          const pSnap = await getDoc(doc(dbClient,'polls', pollId));
          if (pSnap.exists()) setPollDefaultCat((pSnap.data() as any).defaultCategory || null);
        } catch {/* ignore */}
        if (!activeShopId) {
          const settingsSnap = await getDoc(doc(dbClient,'settings','global'));
          const s:any = settingsSnap.exists()? settingsSnap.data() : null;
          activeShopId = s?.defaultShopId || undefined;
        }
        if (!activeShopId) { setCats([]); return; }
        unsub = listenShop(activeShopId, shop => {
          if (!shop) { setCats([]); setShop(null); return; }
          setShop(shop);
          const keys = Object.keys(shop.menu || {});
          setCats(keys);
          // default category logic: prefer poll.defaultCategory, else shop.defaultCategory, else first
          const preferred = (pollDefaultCat && keys.includes(pollDefaultCat)) ? pollDefaultCat : (shop.defaultCategory && keys.includes(shop.defaultCategory) ? shop.defaultCategory : (keys[0] || ''));
          if (!category && preferred) setCategory(preferred);
          else if (category && !keys.includes(category)) setCategory(preferred);
        });
      } catch {
        setCats([]);
      }
    })();
    return () => { if (unsub) unsub(); };
  }, [shopId, pollId, pollDefaultCat]);
  const [submitting, setSubmitting] = useState(false);
  const [toast, setToast] = useState<string>('');
  const [error, setError] = useState<string>('');
  const [hasVote, setHasVote] = useState<boolean>(false);
  const [askClear, setAskClear] = useState(false);
  const [paidInfo, setPaidInfo] = useState<{ amount:number; choice:string }|null>(null);
  const [askChange, setAskChange] = useState(false);
  // local visual bars are derived from current choice only (no live poll counts needed here)
  const bars = useMemo(() => ([
    { key:'brought', label:'brought' },
    { key:'shared', label:'shared' },
    { key:'single', label:'single' },
  ] as const), []);
  const barColor = (k:string)=> {
    if (k==='brought') return 'bg-gradient-to-r from-emerald-400/90 to-teal-300/90';
    if (k==='shared') return 'bg-gradient-to-r from-sky-400/90 to-cyan-300/90';
    return 'bg-gradient-to-r from-violet-400/90 to-fuchsia-400/90';
  };
  const priceFor = (c:'brought'|'shared'|'single', cat?:string|null, qty?:number|null) => {
    if (!shop) return 0;
    const targetCat = cat || pollDefaultCat || shop?.defaultCategory || (shop ? Object.keys(shop.menu||{})[0] : undefined);
    const price = targetCat ? (shop.menu?.[targetCat]?.price || 0) : 0;
    if (c==='single') return price * Math.max(1, Number(qty)||1);
    if (c==='shared') {
      const disc = targetCat ? (shop.sharedDiscountPerPerson?.[targetCat] || 0) : 0;
      return Math.max(0, price - disc);
    }
    return 0;
  };
  const submit = async () => {
    setSubmitting(true); setError('');
    try {
      const cat = choice==='single' ? category : undefined; // shared: no category selection
      const qty = choice==='single' ? Math.max(1, Number(quantity)||1) : undefined;
      // If paid already, confirm before changing
      if (paidInfo) {
        setSubmitting(false);
        setAskChange(true);
        return;
      }
      await castVote(pollId, choice, cat, qty);
      setToast('Vote saved');
      setTimeout(()=> setToast(''), 2500);
    } catch (e:any) {
      setError(e?.message || 'Failed to submit vote');
    } finally {
      // Always clear submitting so the buttons revert from loading state
      setSubmitting(false);
    }
  };
  const onClear = async () => {
    if (!hasVote) return;
    setSubmitting(true); setError('');
    try {
      await clearVote(pollId);
      setToast('Vote cleared');
      setTimeout(()=> setToast(''), 2500);
    } catch (e:any) {
      setError(e?.message || 'Failed to clear vote');
    } finally { setSubmitting(false); }
  };
  // Track whether the current user has a vote to enable/disable Clear button
  useEffect(()=>{
    const uid = auth.currentUser?.uid;
    if (!uid) { setHasVote(false); return; }
    const ref = doc(dbClient,'polls', pollId, 'votes', uid);
    const unsub = onSnapshot(ref, snap => setHasVote(snap.exists()));
    return () => unsub();
  }, [pollId]);
  // Track if current user payment exists to gate change confirmation
  useEffect(()=>{
    const uid = auth.currentUser?.uid;
    if (!uid) { setPaidInfo(null); return; }
    const pref = doc(dbClient,'polls', pollId, 'payments', uid);
    const unsub = onSnapshot(pref, snap => {
      if (!snap.exists()) { setPaidInfo(null); return; }
      const amt = Number((snap.data() as any).amount)||0;
      const ch = String((snap.data() as any).choice||'');
      setPaidInfo({ amount: amt, choice: ch });
    });
    return () => unsub();
  }, [pollId]);
  // Ensure category selected when switching to shared/single
  useEffect(()=>{
  if (choice !== 'brought' && cats.length && !category) setCategory(cats[0]);
    if (choice !== 'single') setQuantity(1);
  }, [choice, cats, category]);
  return (
    <Card className="space-y-4">
      <div className="flex items-center justify-between">
        <div className="text-sm font-semibold text-white">Cast your vote</div>
        <div className="text-[11px] text-slate-200/70">One tap to change later</div>
      </div>
      <Segmented
        value={choice}
        onChange={v=>setChoice(v as any)}
        options={[{value:'brought',label:'brought'},{value:'shared',label:'shared'},{value:'single',label:'single'}]}
        className="w-full justify-between"
      />
      {/* Visual, tappable bars for the options */}
      <div className="space-y-2">
        {bars.map(b => (
          <button key={b.key}
            onClick={()=> setChoice(b.key as any)}
            className={`w-full text-left space-y-1 rounded-2xl border border-transparent px-3 py-3 transition duration-200 ease-liquid hover:bg-white/12 ${
              choice===b.key ? 'bg-white/14 border-white/25 shadow-[0_18px_36px_-24px_rgba(59,130,246,0.6)]' : 'bg-white/5'
            }`}
          >
            <div className="flex items-center text-xs text-slate-200/90 gap-2">
              <span className="font-medium uppercase tracking-wide">{b.label}</span>
              {choice===b.key && (
                <span className="glass-chip ml-auto bg-white/20 text-slate-900 shadow-inner border border-white/40">Selected</span>
              )}
            </div>
            <div className="h-2.5 w-full rounded-full bg-white/12 overflow-hidden">
              <div className={`h-full ${barColor(b.key as string)} transition-all duration-300 ease-liquid`} style={{ width: `${choice===b.key ? 100 : 22}%` }} />
            </div>
          </button>
        ))}
      </div>

      {choice==='single' && (
        <div className="grid grid-cols-3 gap-3 items-end">
          <div className="col-span-2">
            {cats.length>0 ? (
              <Field label="Category">
                <DropdownSelect
                  value={category}
                  onChange={(v)=> setCategory(v)}
                  options={cats.map(c=>({ value:c, label:c }))}
                  placeholder="Choose category"
                />
              </Field>
            ) : (
              <div className="text-[11px] text-amber-600">No categories configured.</div>
            )}
          </div>
          <div>
            <Field label="Qty">
              <div className="flex items-center gap-2">
                <Button type="button" size="sm" variant="outline" onClick={()=> setQuantity(q=> Math.max(1, q-1))}>-</Button>
                <div className="w-10 text-center text-sm">{quantity}</div>
                <Button type="button" size="sm" variant="outline" onClick={()=> setQuantity(q=> q+1)}>+</Button>
              </div>
            </Field>
          </div>
        </div>
      )}
      <div className="flex items-center gap-2 text-[12px]">
        <div className="ml-auto glass-chip bg-white/16 text-slate-100 border border-white/30">
          {choice}{choice==='single' && category? ` · ${category}`: ''}
          {choice==='single' && quantity>1? ` × ${quantity}`:''}
        </div>
      </div>
      <div className="space-y-2">
        <div className="flex gap-2">
          <Button onClick={()=> setAskClear(true)} loading={submitting} disabled={!hasVote || submitting} variant="outline" size="md" className="w-1/3">Clear vote</Button>
          <Button onClick={submit} loading={submitting} disabled={submitting || (choice==='single' && (!category || cats.length===0))} variant="primary" size="md" className="flex-1">Submit Vote</Button>
        </div>
        <Confirm
          open={askClear}
          title="Clear your vote now?"
          description="You can re-vote later as long as the poll is open."
          confirmText="Clear"
          cancelText="Cancel"
          variant="danger"
          loading={submitting}
          onCancel={()=> setAskClear(false)}
          onConfirm={async()=>{ await onClear(); setAskClear(false); }}
        />
        {/* Confirm changing vote after payment */}
        <Confirm
          open={askChange}
          title="Change vote? Payment recorded"
          description={(function(){
            const prevAmt = paidInfo?.amount || 0;
            const nextAmt = priceFor(choice, choice==='single'?category:undefined, choice==='single'?quantity:undefined);
            const delta = nextAmt - prevAmt;
            const deltaStr = delta>0? `+${delta}` : `${delta}`;
            return `You have already paid Rs. ${prevAmt}. New selection costs Rs. ${nextAmt}. Difference: ${deltaStr}. Proceed?`;
          })()}
          confirmText="Yes, change"
          cancelText="Cancel"
          variant="secondary"
          loading={submitting}
          onCancel={()=> { setAskChange(false); setSubmitting(false); }}
          onConfirm={async()=>{
            setSubmitting(true);
            try {
              const cat = choice==='single' ? category : undefined;
              const qty = choice==='single' ? Math.max(1, Number(quantity)||1) : undefined;
              await castVote(pollId, choice, cat, qty);
              setToast('Vote updated');
            } catch (e:any) { setError(e?.message || 'Failed to update vote'); }
            finally { setSubmitting(false); setAskChange(false); }
          }}
        />
        {toast && <div className="text-[11px] text-emerald-300/90">{toast}</div>}
        {error && <div className="text-[11px] text-rose-300/90">{error}</div>}
      </div>
    </Card>
  );
};
