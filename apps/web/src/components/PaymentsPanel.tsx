import React, { useEffect, useMemo, useState } from 'react';
import { auth, db } from '../lib/firebase';
import { collection, doc, getDocs, setDoc, deleteDoc, getDoc, onSnapshot, query, where, updateDoc } from 'firebase/firestore';
import { Card, CardHeader } from './ui/Card';
import { Button } from './ui/Button';
import Input from './ui/Input';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { CheckCircle2, Wallet, Lock, Search, Filter } from 'lucide-react';
import Confirm from './ui/Confirm';
import Avatar from './ui/Avatar';
import { Segmented } from './ui/Segmented';

interface Payment { uid:string; email:string; amount:number; choice:string; }

export const PaymentsPanel: React.FC<{ pollId:string; shopId?:string }> = ({ pollId, shopId }) => {
  const user = auth.currentUser;
  const [payments,setPayments] = useState<Payment[]>([]);
  const [votes,setVotes] = useState<Record<string, any>>({});
  const [loading,setLoading] = useState(true);
  const [status,setStatus] = useState('');
  const [busy,setBusy] = useState(false);
  const [askWithdraw, setAskWithdraw] = useState(false);
  const [askFinalizePayments, setAskFinalizePayments] = useState(false);
  const [shop,setShop] = useState<any>(null);
  const [poll,setPoll] = useState<any>(null);
  const [coveredByFundToday, setCoveredByFundToday] = useState<number>(0);
  const [latestVoteTs, setLatestVoteTs] = useState<number>(0);
  const [latestPaymentTs, setLatestPaymentTs] = useState<number>(0);
  const [latestWithdrawalTs, setLatestWithdrawalTs] = useState<number>(0);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'unpaid'>('all');
  let paymentsUnsub: null | (()=>void) = null;
  let votesUnsub: null | (()=>void) = null;
  useEffect(()=>{ (async () => {
    setLoading(true);
    try {
      // live subscribe to votes
      votesUnsub?.();
      votesUnsub = onSnapshot(collection(db, `polls/${pollId}/votes`), snap => {
        const vMap:Record<string,any> = {};
        let maxTs = 0;
        snap.forEach(d => { const data:any = d.data(); vMap[d.id]=data; maxTs = Math.max(maxTs, Number(data?.updatedAt)||0, Number(data?.createdAt)||0); });
        setVotes(vMap);
        setLatestVoteTs(maxTs);
      });
      // live subscribe to payments so UI updates immediately after Paid/Undo
      paymentsUnsub?.();
      paymentsUnsub = onSnapshot(collection(db, `polls/${pollId}/payments`), snap => {
        let maxTs = 0;
        const arr = snap.docs.map(d => { const amt = Number(d.get('amount'))||0; const ts = Number(d.get('ts'))||0; maxTs = Math.max(maxTs, ts); return ({ uid:d.id, email:d.get('email'), amount: amt, choice:d.get('choice') }); });
        setPayments(arr);
        setLatestPaymentTs(maxTs);
      });
      try {
        const pollSnap = await getDoc(doc(db,'polls', pollId));
        if (pollSnap.exists()) setPoll({ id: pollSnap.id, ...pollSnap.data() });
      } catch {/* ignore */}
      if (shopId) {
        try {
          const { getDoc, doc:docRef } = await import('firebase/firestore');
          const snap = await getDoc(docRef(db,'shops', shopId));
          if (snap.exists()) setShop(snap.data());
        } catch {/* ignore */}
      }
    } finally { setLoading(false); }
  })();
  return () => { paymentsUnsub?.(); paymentsUnsub = null; votesUnsub?.(); votesUnsub = null; };
  }, [pollId, shopId]);

  // Subscribe to same-day fund withdrawals for THIS poll that specifically cover shortage (kind==='shortage_cover')
  useEffect(()=>{
    if (!poll?.date) { setCoveredByFundToday(0); setLatestWithdrawalTs(0); return; }
    const q = query(collection(db, 'fund_ledger'), where('date','==', poll.date), where('type','==','withdrawal'));
    const unsub = onSnapshot(q, snap => {
      let sum = 0; let maxTs = 0;
      snap.forEach(d => {
        if (d.get('kind') === 'shortage_cover' && d.get('pollId') === pollId) {
          sum += Math.max(0, Number(d.get('amount'))||0);
          const created:any = d.get('createdAt');
          // Firestore Timestamp support
          const ms = created?.toMillis ? created.toMillis() : (Number(created)||0);
          if (ms) maxTs = Math.max(maxTs, ms);
        }
      });
      setCoveredByFundToday(sum);
      setLatestWithdrawalTs(maxTs);
    });
    return () => unsub();
  }, [poll?.date, pollId]);

  if (!user) return null;
  const markPaid = async (uid:string, email:string, amount:number, choice:string) => {
    await setDoc(doc(db, `polls/${pollId}/payments/${uid}`), { email, amount, choice, ts: Date.now() });
    setStatus('Updated');
  };
  const revoke = async (uid:string) => { await deleteDoc(doc(db, `polls/${pollId}/payments/${uid}`)); setStatus('Removed'); };
  const paidSet = new Set(payments.map(p=>p.uid));
  const allRows = Object.keys(votes).map(uid => ({ uid, ...votes[uid] }));
  
  // Filter and search logic
  const rows = useMemo(() => {
    let filtered = [...allRows];
    
    // Apply status filter
    if (statusFilter === 'paid') {
      filtered = filtered.filter(r => paidSet.has(r.uid));
    } else if (statusFilter === 'unpaid') {
      filtered = filtered.filter(r => !paidSet.has(r.uid) && r.choice !== 'brought');
    }
    
    // Apply search filter
    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      filtered = filtered.filter(r => 
        (r.email || '').toLowerCase().includes(query) ||
        (r.displayName || '').toLowerCase().includes(query) ||
        r.uid.toLowerCase().includes(query)
      );
    }
    
    // Sort: unpaid first, then by email
    return filtered.sort((a, b) => {
      const aPaid = paidSet.has(a.uid);
      const bPaid = paidSet.has(b.uid);
      if (aPaid !== bPaid) return aPaid ? 1 : -1;
      return (a.email || '').localeCompare(b.email || '');
    });
  }, [allRows, paidSet, searchQuery, statusFilter]);
  
  const priceFor = (choice:string, category?:string|null, quantity?:number|null) => {
    if (!shop || !category) return 0;
    const price = shop.menu?.[category]?.price || 0;
    if (choice === 'single') return price * Math.max(1, Number(quantity)||1);
    if (choice === 'shared') {
      const disc = shop.sharedDiscountPerPerson?.[category] || 0;
      return Math.max(0, price - disc);
    }
    return 0;
  };
  // Totals for summary (computed outside JSX to avoid render-order side effects)
  let totalDue = 0; let totalCollected = 0; let unpaidCount=0; let paidCount=0;
  // compute singles count by category for order cost
  const singlesByCat = useMemo(()=>{
    const map:Record<string,number> = {};
    rows.forEach(r => { if (r.choice==='single' && r.category) { map[r.category] = (map[r.category]||0) + Math.max(1, Number(r.quantity)||1); } });
    return map;
  }, [rows]);
  const orderCost = useMemo(()=>{
    if (!shop) return 0;
    const defCat = (poll?.defaultCategory) || shop?.defaultCategory || (shop ? Object.keys(shop.menu||{})[0] : null);
    let cost = 0;
    const sharedPackets = (poll?.calc?.appliedSharedPackets) ?? (poll?.calc?.P_shared) ?? 0;
    if (defCat) cost += (shop.menu?.[defCat]?.price || 0) * sharedPackets;
    Object.entries(singlesByCat).forEach(([c,n]) => { cost += (shop.menu?.[c]?.price || 0) * n; });
    return cost;
  }, [shop, poll, singlesByCat]);
  // Ensure category for shared defaults to poll.defaultCategory if missing
  function resolveCategory(r:any) {
    return r.category || poll?.defaultCategory || shop?.defaultCategory || (shop ? Object.keys(shop.menu||{})[0] : undefined);
  }
  // Compute totals based on current votes and payments
  const totals = useMemo(() => {
    let due = 0, collected = 0, paid = 0, unpaid = 0;
    const paidUids = new Set(payments.map(p=>p.uid));
    rows.forEach(r => {
      const isPaid = paidUids.has(r.uid);
      const amount = priceFor(r.choice, resolveCategory(r), r.quantity);
      if (r.choice !== 'brought') due += amount;
      if (isPaid) { paid++; collected += amount; }
      else if (r.choice !== 'brought') { unpaid++; }
    });
    return { due, collected, paid, unpaid };
  }, [rows, payments, shop, poll]);
  totalDue = totals.due; totalCollected = totals.collected; paidCount = totals.paid; unpaidCount = totals.unpaid;

  // Shortage prior to applying fund coverage
  const shortageRaw = Math.max(0, orderCost - totalCollected);
  // Only apply as much of today's withdrawals as needed to cover shortage (avoid overcounting unrelated withdrawals)
  const coveredApplied = Math.min(coveredByFundToday, shortageRaw);
  const remainingShortage = Math.max(0, shortageRaw - coveredApplied);
  // Finalize payments: lock payment changes for this poll
  const paymentsFinalized = !!poll?.paymentsFinalized;
  const paymentsFinalizedAt = Number(poll?.paymentsFinalizedAt)||0;
  // Track order updates (shared packet adjustments) & shortage cover withdrawals as reasons to re-finalize
  const lastChangeTs = Math.max(
    latestVoteTs,
    latestPaymentTs,
    latestWithdrawalTs,
    Number(poll?.orderUpdatedAt)||0,
    Number(poll?.orderedAt)||0 // an initial order after payments finalized should also flag
  );
  const needsRefinalize = paymentsFinalized && paymentsFinalizedAt > 0 && lastChangeTs > paymentsFinalizedAt;
  const finalizePayments = async () => {
    setBusy(true);
    setStatus('Finalizing payments…');
    try {
      const now = Date.now();
      await updateDoc(doc(db, 'polls', pollId), { paymentsFinalized: true, paymentsFinalizedAt: now });
      // Optimistically update local poll so UI immediately reflects new finalized timestamp (we only fetched poll once)
  setPoll((prev:any) => prev ? { ...prev, paymentsFinalized: true, paymentsFinalizedAt: now } : prev);
      setStatus('Payments finalized.');
    } catch (e:any) {
      setStatus(e?.message || 'Finalize payments failed');
    } finally { setBusy(false); }
  };
  const adjustPayment = async (uid:string, newAmount:number, newChoice:string) => {
    setBusy(true);
    try {
      await setDoc(doc(db, `polls/${pollId}/payments/${uid}`), { amount: newAmount, choice: newChoice, ts: Date.now() }, { merge: true });
      setStatus('Payment adjusted');
    } catch (e:any) { setStatus(e?.message || 'Adjust failed'); } finally { setBusy(false); }
  };
  // values computed above
  const autoWithdraw = async () => {
  if (remainingShortage <= 0) return;
    setBusy(true);
    setStatus('Withdrawing from fund…');
    try {
    const fn = httpsCallable(functionsClient, 'createWithdrawal');
    await fn({ amount: remainingShortage, note: 'Shortage Cover', pollId });
      setStatus('Withdrawn from fund.');
    } catch (e:any) {
      setStatus(e.message || 'Withdraw failed');
    } finally { setBusy(false); }
  };
  // resolveCategory defined above

  return (
    <>
      {/* Header with Title */}
      <div className="glass-panel glass-tone-sky p-5 space-y-1">
        <h3 className="text-lg font-semibold text-white drop-shadow">Payments</h3>
        <p className="text-xs text-slate-200/80">
          {loading ? 'Loading…' : allRows.length === 0 ? 'No voters yet.' : `${allRows.length} participant${allRows.length !== 1 ? 's' : ''}`}
        </p>
      </div>

      {!loading && allRows.length > 0 && (!paymentsFinalized || needsRefinalize) && (
        <>
          {/* Search and Filter Bar */}
          <div className="glass-panel-soft glass-tone-slate px-4 py-4 mt-4 space-y-4">
            {/* Search Input */}
            <Input
              left={<Search className="h-4 w-4 text-slate-200/80" />}
              placeholder="Search by name or email..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-sm"
            />

            {/* Status Filter Tabs */}
            <div className="flex items-center gap-3">
              <Filter className="h-4 w-4 text-slate-300/70" />
              <Segmented
                value={statusFilter}
                onChange={(v) => setStatusFilter(v as any)}
                options={[
                  { value: 'all', label: `All (${allRows.length})` },
                  { value: 'unpaid', label: `Unpaid (${unpaidCount})` },
                  { value: 'paid', label: `Paid (${paidCount})` },
                ]}
              />
            </div>
          </div>

          {/* Payment Cards */}
          <div className="mt-4 space-y-3">
            {rows.length === 0 ? (
              <Card className="p-6 text-center glass-tone-slate">
                <p className="text-sm text-slate-200/80">No results found</p>
                <button
                  onClick={() => { setSearchQuery(''); setStatusFilter('all'); }}
                  className="mt-2 text-xs text-emerald-200 hover:text-emerald-100 underline"
                >
                  Clear filters
                </button>
              </Card>
            ) : (
              rows.map(r => {
                const paid = paidSet.has(r.uid);
                const amount = priceFor(r.choice, resolveCategory(r), r.quantity);
                const paidRec = payments.find(p => p.uid === r.uid);
                const delta = paid && paidRec ? (amount - Number(paidRec.amount || 0)) : 0;

                return (
                  <Card
                    key={r.uid}
                    className={`p-3 ${paid ? 'glass-tone-emerald border-emerald-400/40' : 'glass-tone-slate border-white/15'} text-slate-200/90`}
                  >
                    {/* Top Row: Name + Status */}
                    <div className="flex items-start justify-between gap-2 mb-2">
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-[13px] text-white truncate leading-tight">
                          {r.displayName || r.email || 'Unknown'}
                        </p>
                        <p className="text-[11px] text-slate-200/70 truncate leading-tight mt-0.5">{r.email || r.uid}</p>
                      </div>
                      {/* Compact Status Badge */}
                      {paid ? (
                        <span className="glass-chip glass-chip-on-dark text-[9px] px-2 py-0.5 shrink-0 border-emerald-300/60 bg-emerald-500/25 text-emerald-100">
                          Paid
                        </span>
                      ) : r.choice === 'brought' ? (
                        <span className="glass-chip glass-chip-on-dark text-[9px] px-2 py-0.5 shrink-0 border-sky-300/60 bg-sky-500/20 text-sky-100">
                          Brought
                        </span>
                      ) : (
                        <span className="glass-chip glass-chip-on-dark text-[9px] px-2 py-0.5 shrink-0 border-amber-300/60 bg-amber-500/20 text-amber-100">
                          Unpaid
                        </span>
                      )}
                    </div>

                    {/* Middle Row: Choice Details + Amount */}
                    <div className="flex items-center justify-between text-[11px] mb-2">
                      <div className="flex items-center gap-1 text-slate-200/80">
                        <span className="capitalize font-medium text-white">{r.choice}</span>
                        {r.category && <><span>•</span><span className="capitalize">{r.category}</span></>}
                        {r.quantity && r.quantity > 1 && <><span>•</span><span>×{r.quantity}</span></>}
                      </div>
                      {r.choice !== 'brought' && (
                        <span className="font-semibold text-white">Rs. {amount}</span>
                      )}
                    </div>

                    {/* Delta Warning (compact) */}
                    {delta !== 0 && (
                      <div className="mb-2 px-3 py-1 rounded-full border border-amber-300/60 bg-amber-500/25 text-[10px] text-amber-100 flex items-center justify-between">
                        <span>Changed</span>
                        <span className="font-semibold">{delta > 0 ? `+${delta}` : delta}</span>
                      </div>
                    )}

                    {/* Action Buttons - Smaller */}
                    <div className="flex gap-1.5">
                      {!paymentsFinalized && !paid && r.choice !== 'brought' && (
                        <Button
                          onClick={() => markPaid(r.uid, r.email || '', amount, r.choice)}
                          disabled={poll?.state === 'open'}
                          size="sm"
                          variant="primary"
                          className="flex-1"
                        >
                          Paid (Rs {amount})
                        </Button>
                      )}
                      {!paymentsFinalized && paid && (
                        <>
                          <Button
                            onClick={() => revoke(r.uid)}
                            disabled={poll?.state === 'open'}
                            size="sm"
                            variant="danger"
                            className="flex-1"
                          >
                            Undo
                          </Button>
                          {delta !== 0 && (
                            <Button
                              onClick={() => adjustPayment(r.uid, amount, r.choice)}
                              disabled={poll?.state === 'open'}
                              size="sm"
                              variant="warning"
                              className="flex-1"
                            >
                              Adjust ({delta > 0 ? `+${delta}` : delta})
                            </Button>
                          )}
                        </>
                      )}
                      {paymentsFinalized && !needsRefinalize && r.choice !== 'brought' && (
                        <div className="flex-1 text-center text-[11px] text-slate-300/70 py-1.5">
                          Locked
                        </div>
                      )}
                    </div>
                  </Card>
                );
              })
            )}
          </div>

          {/* Helper Messages */}
          {poll?.state === 'open' && !paymentsFinalized && (
            <div className="mt-3 glass-panel-soft glass-tone-sky px-4 py-2 text-xs text-slate-200/80">
              Close the poll to capture payments or undo.
            </div>
          )}
          {paymentsFinalized && needsRefinalize && (
            <div className="mt-3 glass-panel-soft glass-tone-amber px-4 py-2 text-xs text-amber-100">
              Changes since finalization detected. Review and finalize again.
            </div>
          )}
        </>
      )}
      
      {status && (
        <div className="glass-chip glass-chip-on-dark mt-3">{status}</div>
      )}
      {/* Payment Summary Card */}
      <Card className="mt-3 glass-tone-sky">
        <CardHeader title="Payment Summary" subtitle={poll?.state==='ordered' ? 'Order placed' : poll?.state==='en_route' ? 'En route' : poll?.state==='delivered' ? 'Delivered' : undefined} className="px-4 pt-4 text-white" />
        <div className="px-4 pb-4 space-y-2 text-[12px] text-slate-200/80">
          <div className="flex items-center justify-between"><span>Total Due</span><span className="font-semibold text-white">Rs. {totalDue}</span></div>
          <div className="flex items-center justify-between"><span>Collected</span><span className="font-semibold text-white">Rs. {totalCollected}</span></div>
          <div className={`flex items-center justify-between ${totalDue-totalCollected>0?'text-amber-200':'text-slate-200/80'}`}><span>Outstanding</span><span className="font-semibold text-white">Rs. {totalDue - totalCollected}</span></div>
          {shop && (
            <div className="flex items-center justify-between"><span>Order Cost</span><span className="font-semibold text-white">Rs. {orderCost}</span></div>
          )}
          <div className="flex items-center justify-between"><span>Withdrawals Applied</span><span className="font-semibold text-white">Rs. {coveredApplied}</span></div>
          <div className={`flex items-center justify-between ${remainingShortage>0?'text-amber-200':'text-slate-200/80'}`}><span>Remaining Shortage</span><span className="font-semibold text-white">Rs. {remainingShortage}</span></div>
          <div className="flex items-center justify-between border-t border-white/20 pt-2 mt-1"><span>Balance After Order</span><span className="font-semibold text-white">Rs. {Math.max(0, (totalCollected + coveredApplied) - orderCost)}</span></div>
          <div className="flex items-center justify-between"><span>Participants Paid</span><span className="font-semibold text-white">{paidCount}</span></div>
          <div className="flex items-center justify-between"><span>Participants Unpaid</span><span className="font-semibold text-white">{unpaidCount}</span></div>
          {paymentsFinalized && !needsRefinalize && (
            <div className="mt-1 text-emerald-200 text-[11px] flex items-center gap-1"><CheckCircle2 className="h-3.5 w-3.5"/> Payments finalized</div>
          )}
          {paymentsFinalized && needsRefinalize && (
            <div className="mt-1 text-amber-200 text-[11px]">Changes after finalization detected (votes/payments/order/withdrawals). Review and finalize again.</div>
          )}
          {!paymentsFinalized && poll && (poll.state==='closed' || poll.state==='open') && (
            <div className="mt-1 text-[11px] text-slate-200/70">Place the order first to enable payment finalization.</div>
          )}
          <div className="pt-2 flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="secondary"
              loading={busy}
              disabled={busy || remainingShortage === 0}
              onClick={()=> remainingShortage>0 && setAskWithdraw(true)}
              iconLeft={<Wallet className="h-4 w-4"/>}
            >
              Withdraw Rs. {remainingShortage}
            </Button>
            <Button
              size="sm"
              variant="primary"
              loading={busy}
              disabled={busy || remainingShortage>0 || !poll || (poll.state!=='ordered' && poll.state!=='en_route' && poll.state!=='delivered') || (paymentsFinalized && !needsRefinalize)}
              onClick={()=> setAskFinalizePayments(true)}
              iconLeft={<Lock className="h-4 w-4"/>}
            >
              {needsRefinalize ? 'Re-Finalize Payments' : 'Finalize Payments'}
            </Button>
          </div>
          <Confirm open={askWithdraw} title={`Withdraw Rs. ${remainingShortage}?`} description="Cover order cost from fund for today." confirmText="Withdraw" cancelText="Cancel" variant="danger" loading={busy} onCancel={()=> setAskWithdraw(false)} onConfirm={async()=>{ await autoWithdraw(); setAskWithdraw(false); }} />
          <Confirm open={askFinalizePayments} title={needsRefinalize ? 'Re-finalize payments?' : 'Finalize payments?'} description={needsRefinalize ? 'Update the finalized payments snapshot after recent changes.' : 'Locks payment changes for today. You can still finalize the day from the Order tab.'} confirmText={needsRefinalize ? 'Re-Finalize Payments' : 'Finalize Payments'} cancelText="Cancel" variant="primary" loading={busy} onCancel={()=> setAskFinalizePayments(false)} onConfirm={async()=>{ await finalizePayments(); setAskFinalizePayments(false); }} />
        </div>
      </Card>
    </>
  );
};

export default PaymentsPanel;
