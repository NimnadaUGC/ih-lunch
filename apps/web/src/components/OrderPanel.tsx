import React, { useEffect, useMemo, useState } from 'react';
import { db, functionsClient } from '../lib/firebase';
import { collection, doc, getDoc, getDocs, updateDoc } from 'firebase/firestore';
import { Button } from './ui/Button';
import { Card, CardHeader } from './ui/Card';
import { Phone, ShoppingCart, Truck, PackageCheck, Lightbulb, CheckCircle2, Minus, Plus, Trash2, MessageCircle } from 'lucide-react';
import Confirm from './ui/Confirm';
import { httpsCallable } from 'firebase/functions';

export const OrderPanel: React.FC<{ poll: any }> = ({ poll }) => {
  const [shared, setShared] = useState<number>(poll?.calc?.appliedSharedPackets || poll?.calc?.P_shared || 0);
  const [singlesByCat, setSinglesByCat] = useState<Record<string, number>>({});
  const [shop, setShop] = useState<any>(null);
  const [phones, setPhones] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [showSuggest, setShowSuggest] = useState(false);
  const [askOrdered, setAskOrdered] = useState(false);
  const [askEnRoute, setAskEnRoute] = useState(false);
  const [askDelivered, setAskDelivered] = useState(false);
  const [askFinalizeDay, setAskFinalizeDay] = useState(false);
  const [busy, setBusy] = useState(false);
  const [finalizeStatus, setFinalizeStatus] = useState<string | null>(null);
  const [confirmEditAfterOrder, setConfirmEditAfterOrder] = useState(false);
  const [pendingDelta, setPendingDelta] = useState<1|-1|0>(0);
  const [editingAfterOrder, setEditingAfterOrder] = useState(false);
  const [originalShared, setOriginalShared] = useState<number>(poll?.calc?.appliedSharedPackets || 0);
  const [askRemoveLockedPackets, setAskRemoveLockedPackets] = useState(false);
  useEffect(()=>{ 
    const baseShared = poll?.calc?.appliedSharedPackets || poll?.calc?.P_shared || 0; 
    setShared(baseShared); 
    setOriginalShared(poll?.calc?.appliedSharedPackets || baseShared); 
    setEditingAfterOrder(false); 
  }, [poll?.id, poll?.calc?.appliedSharedPackets, poll?.calc?.P_shared]);
  useEffect(()=>{
    (async ()=>{
      // compute singles per category from votes
      const vSnap = await getDocs(collection(db, `polls/${poll.id}/votes`));
      const map: Record<string, number> = {};
      vSnap.forEach(d => { const v:any = d.data(); if (v.choice==='single' && v.category) map[v.category] = (map[v.category]||0) + Math.max(1, v.quantity||1); });
      setSinglesByCat(map);
      if (poll.shopId) {
        const sSnap = await getDoc(doc(db,'shops', poll.shopId));
        if (sSnap.exists()) {
          const s:any = sSnap.data();
          setShop(s);
          setPhones(s.phoneNumbers || []);
        }
      } else {
        setShop(null); setPhones([]);
      }
    })();
  }, [poll?.id, poll?.shopId]);

  const totalByCat = useMemo(()=>{
    const defCat = poll?.defaultCategory || shop?.defaultCategory || (shop ? Object.keys(shop.menu||{})[0] : null);
    const out: Record<string, number> = {};
    // Include both shared packets and locked packets in default category
    const sharedTotal = shared + Number(poll?.lockedPackets || 0);
    if (defCat) out[defCat] = (out[defCat]||0) + sharedTotal;
    Object.entries(singlesByCat).forEach(([c,n]) => { out[c] = (out[c]||0) + n; });
    return out;
  }, [shared, singlesByCat, poll?.defaultCategory, shop?.defaultCategory, shop?.menu, poll?.lockedPackets]);

  const totalPackets = Object.values(totalByCat).reduce((a,b)=>a+b,0);

  const applySuggestion = async () => {
    const base = Math.max(0, Number(poll?.calc?.P_shared) || 0);
    const d = Number(poll?.calc?.delta) || 0;
    const suggested = Math.max(0, base + d);
    await updateDoc(doc(db,'polls', poll.id), { 'calc.appliedSharedPackets': suggested });
    setShared(suggested);
  };

  const callShop = () => {
    if (phones[0]) window.location.href = `tel:${phones[0]}`;
  };

  const markState = async (state:'ordered'|'en_route'|'delivered', opts?: { updateOnly?: boolean }) => {
    setLoading(true);
    try {
      if (state==='ordered') {
        if (opts?.updateOnly) {
          await updateDoc(doc(db,'polls', poll.id), { 'calc.appliedSharedPackets': shared, orderUpdatedAt: Date.now() });
        } else {
          await updateDoc(doc(db,'polls', poll.id), { state, orderedAt: Date.now(), 'calc.appliedSharedPackets': shared });
        }
      } else if (state==='en_route') {
        await updateDoc(doc(db,'polls', poll.id), { state, enRouteAt: Date.now() });
      } else {
        await updateDoc(doc(db,'polls', poll.id), { state, deliveredAt: Date.now() });
      }
    } finally { setLoading(false); }
  };

  const finalizeDay = async () => {
    setBusy(true);
    setFinalizeStatus(null);
    try {
      const fn = httpsCallable(functionsClient, 'finalizeDay');
      await fn({ pollId: poll.id });
      // Immediately reflect finalization in the poll document for UI gating
      await updateDoc(doc(db,'polls', poll.id), { finalizedAt: Date.now() });
      setFinalizeStatus('Day finalized and recorded.');
    } catch (e:any) {
      // Do NOT mark finalized if backend rejected (e.g. payments_outdated)
      const msg = e?.message || 'Finalize failed';
      setFinalizeStatus(msg.includes('payments_outdated') ? 'Finalize failed: payments changed after you finalized. Re-finalize payments first.' : msg);
      console.error('finalizeDay error', e);
    } finally { setBusy(false); }
  };

  const baseline = Math.max(0, Number(poll?.calc?.P_shared) || 0);
  const delta = Number(poll?.calc?.delta) || 0;
  const suggested = baseline + delta;
  const adequacy = String(poll?.calc?.adequacy || '').replace('_',' ');
  const actualR = Number(poll?.calc?.actualR || 0) || 0;

  const attemptAdjustShared = (delta:1|-1) => {
    // Allow edits pre-order or if currently editingAfterOrder (already confirmed) while still in ordered state
    if (poll.state === 'closed') { setShared(v=>Math.max(0, v + delta)); return; }
    if (poll.state === 'ordered') {
      if (editingAfterOrder) { setShared(v=>Math.max(0, v + delta)); return; }
      setPendingDelta(delta); setConfirmEditAfterOrder(true); return;
    }
    // Disallow edits once en_route or delivered
    return;
  };

  return (
    <>
      {/* Summary card after order placement */}
      {['ordered','en_route','delivered'].includes(poll.state) && (
        <Card className="mb-3">
          <CardHeader title="Current Order" subtitle={poll.state==='ordered' ? 'Placed and awaiting pickup' : poll.state==='en_route' ? 'On the way' : 'Delivered'} className="px-4 pt-4" />
          <div className="px-4 pb-4 space-y-2 text-[12px]">
            <div className="flex items-center justify-between"><span className="text-slate-600">Shared packets</span><span className="font-semibold">{originalShared}</span></div>
            {Number(poll?.lockedPackets || 0) > 0 && (
              <div className="flex items-center justify-between"><span className="text-violet-600 flex items-center gap-1"><MessageCircle className="h-3.5 w-3.5" />Locked (via Chat)</span><span className="font-semibold text-violet-900">{poll.lockedPackets}</span></div>
            )}
            <div className="space-y-1">
              <div className="text-slate-600 font-medium">Singles</div>
              {Object.keys(singlesByCat).length===0 && <div className="text-slate-500">None</div>}
              {Object.entries(singlesByCat).map(([c,n]) => (
                <div key={c} className="flex items-center justify-between"><span>{c}</span><span className="font-medium">{n}</span></div>
              ))}
            </div>
            <div className="flex items-center justify-between pt-1 border-t border-slate-100 mt-2"><span className="text-slate-600">Total packets</span><span className="font-semibold">{originalShared + Number(poll?.lockedPackets || 0) + Object.values(singlesByCat).reduce((a,b)=>a+b,0)}</span></div>
            {editingAfterOrder && shared!==originalShared && (
              <div className="mt-2 text-amber-600 text-[11px]">Pending change: shared will become {shared}. Press Update Order to apply.</div>
            )}
          </div>
        </Card>
      )}
      <Card className="space-y-2">
        <CardHeader title="Order" subtitle="Adjust quantities and place the order" className="px-4 pt-4" />
        <div className="px-4 pb-3 space-y-4">
          {/* Shared packets stepper */}
          <div>
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-sm font-semibold">Shared packets</div>
                {poll?.calc && (
                  <div className="mt-1 text-[11px] text-slate-600 flex flex-wrap items-center gap-1">
                    <span className="inline-flex items-center gap-1 bg-slate-100 rounded px-1.5 py-0.5">Suggested <span className="font-medium">{suggested}</span></span>
                    <span className="text-slate-500">(baseline {baseline}, delta {delta>=0?`+${delta}`:delta})</span>
                  </div>
                )}
              </div>
              <div className="flex items-center gap-1">
                <Button size="sm" variant="outline" aria-label="Decrease" disabled={shared===0 || ['en_route','delivered'].includes(poll.state)} onClick={()=>attemptAdjustShared(-1)} className="w-8 px-0"><Minus className="h-3.5 w-3.5"/></Button>
                <div className="w-10 text-center font-semibold tabular-nums text-sm">{shared}</div>
                <Button size="sm" variant="outline" aria-label="Increase" disabled={['en_route','delivered'].includes(poll.state)} onClick={()=>attemptAdjustShared(1)} className="w-8 px-0"><Plus className="h-3.5 w-3.5"/></Button>
              </div>
            </div>
            {poll?.calc && (
              <div className="mt-2 text-[11px] text-slate-600">
                Target ratio <span className="font-medium">{actualR}</span> – adequacy: <span className="font-medium capitalize">{adequacy || 'n/a'}</span>
              </div>
            )}
          </div>

          {/* Locked packets (manager-only via requests) - Always visible */}
          <div className={`rounded-md px-3 py-2 text-[12px] ${Number(poll?.lockedPackets || 0) > 0 ? 'bg-violet-50 border border-violet-200' : 'bg-slate-50 border border-slate-200'}`}>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <MessageCircle className={`h-4 w-4 ${Number(poll?.lockedPackets || 0) > 0 ? 'text-violet-700' : 'text-slate-500'}`} />
                <span className={`font-medium ${Number(poll?.lockedPackets || 0) > 0 ? 'text-violet-700' : 'text-slate-600'}`}>Packets (via Chat):</span>
                <span className={`font-semibold ${Number(poll?.lockedPackets || 0) > 0 ? 'text-violet-900' : 'text-slate-600'}`}>{Number(poll?.lockedPackets || 0) === 0 ? 'None' : poll.lockedPackets}</span>
              </div>
              {Number(poll?.lockedPackets || 0) > 0 && (
                <button
                  type="button"
                  className="inline-flex items-center gap-1 rounded text-rose-600 hover:text-rose-800 px-2 py-1 text-[11px] hover:bg-rose-100"
                  onClick={() => setAskRemoveLockedPackets(true)}
                >
                  <Trash2 className="h-3.5 w-3.5" /> Remove
                </button>
              )}
            </div>
          </div>
          <Confirm
            open={askRemoveLockedPackets}
            title="Remove locked packets?"
            description={`This will remove ${poll?.lockedPackets || 0} locked packets. Users will need to resubmit requests to add them back.`}
            onConfirm={async () => {
              setAskRemoveLockedPackets(false);
              try {
                await updateDoc(doc(db, 'polls', poll.id), { lockedPackets: 0, orderUpdatedAt: Date.now() });
              } catch (e) { console.error('Failed to remove locked packets', e); }
            }}
            onCancel={() => setAskRemoveLockedPackets(false)}
          />

          {/* Singles */}
          <div>
            <div className="text-sm font-semibold mb-1">Singles by category</div>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              {Object.keys(singlesByCat).length===0 && <div className="text-slate-500 col-span-2">None</div>}
              {Object.entries(singlesByCat).map(([c,n]) => (
                <div key={c} className="rounded border border-slate-200 bg-white px-2 py-1 flex items-center justify-between">
                  <span>{c}</span><span className="font-medium">{n}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Totals */}
          <div>
            <div className="text-sm font-semibold mb-1">Total packets by category</div>
            <div className="grid grid-cols-2 gap-2 text-[12px]">
              {Object.entries(totalByCat).map(([c,n]) => (
                <div key={c} className="rounded bg-slate-50 px-2 py-1 flex items-center justify-between">
                  <span>{c}</span><span className="font-semibold">{n}</span>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between text-[12px] text-slate-700">
              <span>Total packets</span>
              <span className="font-semibold">{totalPackets}</span>
            </div>
          </div>
        </div>
      </Card>

      {/* Action buttons */}
      <div className="mt-3 flex flex-wrap gap-2 text-[11px]">
        <Button size="sm" variant="secondary" onClick={()=>setShowSuggest(true)} iconLeft={<Lightbulb className="h-3.5 w-3.5"/>}>Apply Suggestion</Button>
        <Button size="sm" variant="outline" onClick={callShop} disabled={!phones[0]} iconLeft={<Phone className="h-3.5 w-3.5"/>}>{phones[0] ? 'Call Shop' : 'No Phone'}</Button>
        <div className="w-full h-0 basis-full" /> {/* wrap break */}
        {poll.state==='closed' && (
          <Button size="sm" variant="primary" loading={loading} disabled={loading} onClick={()=> setAskOrdered(true)} iconLeft={<ShoppingCart className="h-3.5 w-3.5"/>}>Ordered</Button>
        )}
        {poll.state==='ordered' && (
          <Button size="sm" variant={shared!==originalShared ? 'primary':'subtle'} loading={loading} disabled={loading || (shared===originalShared && !editingAfterOrder)} onClick={()=> setAskOrdered(true)} iconLeft={<ShoppingCart className="h-3.5 w-3.5"/>}>{shared!==originalShared ? 'Update Order' : 'Ordered'}</Button>
        )}
        <Button size="sm" variant="warning" loading={loading} disabled={loading || poll.state!=='ordered'} onClick={()=> setAskEnRoute(true)} iconLeft={<Truck className="h-3.5 w-3.5"/>}>En Route</Button>
        <Button size="sm" variant="secondary" loading={loading} disabled={loading || poll.state!=='en_route'} onClick={()=> setAskDelivered(true)} iconLeft={<PackageCheck className="h-3.5 w-3.5"/>}>Delivered</Button>
        {(() => {
          const paymentsFinalized = !!poll?.paymentsFinalized;
          const pFinalizedAt = Number((poll as any)?.paymentsFinalizedAt)||0;
          const lastChangeTs = Math.max(
            Number((poll as any)?.orderUpdatedAt)||0,
            Number((poll as any)?.orderedAt)||0
          );
          const needsRefinalize = paymentsFinalized && pFinalizedAt>0 && lastChangeTs > pFinalizedAt;
          const disabled = busy || poll.state!=='delivered' || !paymentsFinalized || needsRefinalize;
          return (
            <Button size="sm" variant="primary" loading={busy} disabled={disabled} onClick={()=> setAskFinalizeDay(true)} iconLeft={<CheckCircle2 className="h-3.5 w-3.5"/>}>
              {needsRefinalize ? 'Re-Finalize Payments First' : 'Finalize Day'}
            </Button>
          );
        })()}
      </div>
      {finalizeStatus && (
        <div className={`mt-2 text-[11px] ${/failed/i.test(finalizeStatus)?'text-rose-700':'text-emerald-700'}`}>{finalizeStatus}</div>
      )}

      {/* Confirms */}
  <Confirm open={askOrdered} title={poll.state==='ordered' ? 'Update order?' : 'Mark as Ordered?'} description={poll.state==='ordered' ? 'Apply the new shared packet quantity. This will update the recorded order.' : 'This locks in shared packets.'} confirmText={poll.state==='ordered' ? 'Update Order' : 'Mark Ordered'} cancelText="Cancel" variant="primary" loading={loading} onCancel={()=> setAskOrdered(false)} onConfirm={async()=>{ await markState('ordered', { updateOnly: poll.state==='ordered' }); if (poll.state==='ordered') { setOriginalShared(shared); setEditingAfterOrder(false); } setAskOrdered(false); }} />
  <Confirm open={confirmEditAfterOrder} title="Modify ordered quantity?" description="You have already placed the order. Changing shared packets means you must update the order record." confirmText="Allow Edit" cancelText="Cancel" variant="warning" loading={false} onCancel={()=>{ setConfirmEditAfterOrder(false); setPendingDelta(0); }} onConfirm={()=>{ setConfirmEditAfterOrder(false); setEditingAfterOrder(true); if (pendingDelta) setShared(v=>Math.max(0, v + pendingDelta)); setPendingDelta(0); }} />
      <Confirm open={askEnRoute} title="Mark as En Route?" confirmText="Mark En Route" cancelText="Cancel" variant="secondary" loading={loading} onCancel={()=> setAskEnRoute(false)} onConfirm={async()=>{ await markState('en_route'); setAskEnRoute(false); }} />
      <Confirm open={askDelivered} title="Mark as Delivered?" confirmText="Mark Delivered" cancelText="Cancel" variant="secondary" loading={loading} onCancel={()=> setAskDelivered(false)} onConfirm={async()=>{ await markState('delivered'); setAskDelivered(false); }} />
      <Confirm open={askFinalizeDay} title="Finalize the day?" description="Records the day's funds and writes to the ledger. Requires payments to cover cost." confirmText="Finalize Day" cancelText="Cancel" variant="primary" loading={busy} onCancel={()=> setAskFinalizeDay(false)} onConfirm={async()=>{ await finalizeDay(); setAskFinalizeDay(false); }} />

      {/* Suggestion modal */}
      {showSuggest && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" onClick={()=>setShowSuggest(false)}>
          <div className="bg-white rounded-2xl w-full max-w-sm p-5 shadow-xl" onClick={e=>e.stopPropagation()}>
            <h3 className="text-base font-semibold tracking-tight">Suggestion details</h3>
            {poll?.calc ? (
              <div className="text-[12px] text-slate-700 mt-3 space-y-3">
                <p>
                  Based on current voters, ordering about <span className="font-semibold">{Math.max(0, suggested)}</span> shared packet(s)
                  will target a people-per-packet ratio of <span className="font-semibold">{actualR}</span> which we consider
                  <span className="font-semibold"> {adequacy || '—'}</span>.
                </p>
                <div className="rounded bg-slate-50 p-2 divide-y divide-slate-200">
                  <div className="flex items-center justify-between text-[11px] pb-1"><span>Baseline shared</span><span className="font-medium">{baseline}</span></div>
                  <div className="flex items-center justify-between text-[11px] pt-1"><span>Adjustment</span><span className="font-medium">{delta >=0 ? `+${delta}`: delta}</span></div>
                </div>
              </div>
            ) : (
              <div className="text-[12px] text-slate-600 mt-2">No calculation available.</div>
            )}
            <div className="mt-5 flex gap-2 justify-end">
              <Button size="sm" variant="outline" onClick={()=>setShowSuggest(false)}>Cancel</Button>
              <Button size="sm" variant="primary" onClick={async()=>{ await applySuggestion(); setShowSuggest(false); }}>Apply</Button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default OrderPanel;
