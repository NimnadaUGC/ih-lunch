import React, { useEffect, useState } from 'react';
import { listenTodayPoll, openTodayPollWithFallback, startQuickPollWithFallback } from '../lib/api';
import { FundsWidget } from '../components/FundsWidget';
import { Card, CardHeader } from '../components/ui/Card';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { db } from '../lib/firebase';
import { doc, getDoc } from 'firebase/firestore';
import Segmented from '../components/ui/Segmented';
import ManagerShopBar from '../components/ManagerShopBar';
import OrderPanel from '../components/OrderPanel';
import PaymentsPanel from '../components/PaymentsPanel';
import { Button } from '../components/ui/Button';
import Confirm from '../components/ui/Confirm';
import { Clock10, Clock3, Bell, XCircle, Ban } from 'lucide-react';
import { PollCard } from '../components/PollCard';
import ForceCollectionWidget from '../components/ForceCollectionWidget';

// Dedicated Manager page (no Home/AuthGate duplication)
export const ManagerPage: React.FC = () => {
  const [poll, setPoll] = useState<any | null>(null);
  const [loading, setLoading] = useState(true);
  const [calling, setCalling] = useState(false);
  const [nextStartAt, setNextStartAt] = useState<number | null>(null);
  const [tab, setTab] = useState<'poll'|'order'|'payments'|'pool'>('poll');

  useEffect(() => {
    const unsub = listenTodayPoll(p => { setPoll(p); setLoading(false); });
    return () => unsub();
  }, []);

  // When finalized, reset to 'no poll yet' UI to match Home page
  const isFinalized = !!(poll && poll.state === 'delivered' && (poll as any).finalizedAt);
  useEffect(() => {
    if (isFinalized && tab !== 'poll') setTab('poll');
  }, [isFinalized]);

  // Compute next poll start from settings (Asia/Colombo) to match Home page messaging
  useEffect(() => {
    (async () => {
      try {
        const snap = await getDoc(doc(db, 'settings', 'global'));
        if (!snap.exists()) return;
        const s:any = snap.data();
        const tz = 'Asia/Colombo';
        const openTime: string = s.pollOpenTime || '08:30';
        const days: string[] = s.pollDaysOfWeek || [];
        const now = new Date();
        for (let i=0;i<14;i++) {
          const day = new Date(now.getTime() + i*24*60*60*1000);
          const dStr = day.toLocaleDateString('en-US', { timeZone: tz });
          const midnight = new Date(dStr + ' 00:00:00 GMT+0530');
          const weekday = midnight.getDay().toString();
          if (days.length && !days.includes(weekday)) continue;
          const openDate = new Date(dStr + ' ' + openTime + ':00 GMT+0530');
          if (i===0) {
            if (now.getTime() < openDate.getTime()) { setNextStartAt(openDate.getTime()); break; }
          } else { setNextStartAt(openDate.getTime()); break; }
        }
      } catch {/* ignore */}
    })();
  }, []);

  const openToday = async () => { 
    try { 
      setErrorMsg(null);
      setCalling(true); 
      await openTodayPollWithFallback(); 
    } catch (e: any) {
      // Expected error: day already finalized - show user-friendly message in UI
      const msg = e?.message || 'Failed to open poll';
      setErrorMsg(msg);
    } finally { 
      setCalling(false); 
    } 
  };

  const quickPoll = async () => { 
    try { 
      setErrorMsg(null);
      setCalling(true); 
      await startQuickPollWithFallback(30); 
    } catch (e: any) {
      // Expected error: day already finalized - show user-friendly message in UI
      const msg = e?.message || 'Failed to start quick poll';
      setErrorMsg(msg);
    } finally { 
      setCalling(false); 
    } 
  };

  const extend = async (mins:number) => {
    if (!poll) return;
    try {
      setCalling(true);
      const fn = httpsCallable(functionsClient, 'extendPollClose');
      await fn({ pollId: poll.id, minutes: mins });
    } finally { setCalling(false); }
  };

  const [confirmClose, setConfirmClose] = useState(false);
  const [confirmTerminate, setConfirmTerminate] = useState(false);
  const [confirmOpenToday, setConfirmOpenToday] = useState(false);
  const [confirmQuick, setConfirmQuick] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string|null>(null);
  return (
    <div className="space-y-6 py-6">
      <div className="glass-toolbar glass-tone-sky flex items-center justify-between gap-4">
        <Segmented
          value={tab}
          onChange={v=>setTab(v as any)}
          options={[
            {value:'poll',label:'Poll'},
            {value:'order',label:'Order'},
            {value:'payments',label:'Payments'},
            {value:'pool',label:'Pool'}
          ]}
          className="flex-1 justify-evenly"
        />
        <div className="hidden md:flex gap-2 text-[11px] text-slate-200/70">
          <span className="glass-chip glass-chip-on-dark">Manager Console</span>
        </div>
      </div>

  {(!poll || isFinalized) && (
        <div className="glass-panel glass-tone-emerald p-5 space-y-3">
          <div>
            <h3 className="text-base font-semibold text-white drop-shadow">No poll yet</h3>
            <p className="text-[12px] text-slate-200/75 mt-1">Managers can open today&apos;s poll or start a quick poll.</p>
          </div>
          {nextStartAt && (
            <div className="glass-chip glass-chip-on-dark text-[11px] inline-flex">{`Next poll · ${new Date(nextStartAt).toLocaleString(undefined, { weekday:'short', day:'2-digit', month:'short', hour:'2-digit', minute:'2-digit' })}`}</div>
          )}
          <div className="flex flex-wrap gap-2 pt-2">
            <Button disabled={calling} onClick={()=> setConfirmOpenToday(true)} size="sm" variant="primary" iconLeft={<Clock10 className="h-3.5 w-3.5" />}>
              Open today&apos;s poll
            </Button>
            <Button disabled={calling} onClick={()=> setConfirmQuick(true)} size="sm" variant="secondary" iconLeft={<Clock3 className="h-3.5 w-3.5" />}>
              Start quick 30 min poll
            </Button>
          </div>
          {calling && <div className="text-[11px] text-slate-200/70">Working…</div>}
          {errorMsg && <div className="text-[11px] text-rose-100 bg-rose-500/20 border border-rose-400/30 rounded-2xl px-3 py-2">{errorMsg}</div>}
        </div>
      )}

  {poll && !isFinalized && tab==='poll' && (
        <div className="space-y-5">
          <ManagerShopBar pollId={poll.id} shopId={poll.shopId} defaultCategory={poll.defaultCategory} pollState={poll.state} counts={poll.counts} />
          <PollCard
            brought={poll.counts?.brought||0}
            shared={poll.counts?.shared||0}
            single={poll.counts?.single||0}
            ratio={poll.adequacyPeoplePerPacket||1.45}
            state={poll.state}
            appliedSharedPackets={poll.calc?.appliedSharedPackets}
            dateLabel={new Date().toLocaleDateString(undefined,{weekday:'short', day:'2-digit', month:'short'})}
          />
          <div className="glass-panel-soft glass-tone-sky px-4 py-3 flex flex-wrap items-center gap-2 text-[11px]">
            {/* Extend group */}
            <div className="flex gap-2">
              <Button size="sm" variant="secondary" loading={calling} disabled={calling || (poll.state!=='open' && poll.state!=='closed')} onClick={()=>extend(10)} iconLeft={<Clock10 className="h-3.5 w-3.5"/>}>Extend 10m</Button>
              <Button size="sm" variant="secondary" loading={calling} disabled={calling || (poll.state!=='open' && poll.state!=='closed')} onClick={()=>extend(30)} iconLeft={<Clock3 className="h-3.5 w-3.5"/>}>Extend 30m</Button>
            </div>
            {/* Reminder */}
            <Button size="sm" variant="outline" loading={calling} disabled={calling || poll.state!=='open'} onClick={async()=>{ try{ setCalling(true); const fn = httpsCallable(functionsClient,'remindNonVoters'); await fn({}); } finally { setCalling(false);} }} iconLeft={<Bell className="h-3.5 w-3.5"/>}>Remind Non-Voters</Button>
            {/* Close & Terminate aligned to right on wide screens */}
            <div className="flex gap-2 ml-auto">
              <Button size="sm" variant="warning" loading={calling} disabled={calling || poll.state!=='open'} onClick={()=> setConfirmClose(true)} iconLeft={<XCircle className="h-3.5 w-3.5"/>}>Close</Button>
              <Button size="sm" variant="danger" loading={calling} disabled={calling} onClick={()=> setConfirmTerminate(true)} iconLeft={<Ban className="h-3.5 w-3.5"/>}>Terminate</Button>
            </div>
          </div>
        </div>
      )}

  {poll && !isFinalized && tab==='order' && (
        <OrderPanel poll={poll} />
      )}

  {poll && !isFinalized && tab==='payments' && (
        <PaymentsPanel pollId={poll.id} shopId={poll.shopId} />
      )}

      {tab==='pool' && (
        <div className="space-y-4">
          <FundsWidget />
          <ForceCollectionWidget />
        </div>
      )}

      {/* Confirm dialogs */}
      <Confirm
        open={confirmOpenToday}
        title="Open today's poll?"
        description="This creates today's poll using current settings."
        confirmText="Open"
        cancelText="Cancel"
        loading={calling}
        onCancel={()=> setConfirmOpenToday(false)}
        onConfirm={async()=>{ try { setCalling(true); await openToday(); } finally { setCalling(false); setConfirmOpenToday(false); } }}
      />
      <Confirm
        open={confirmQuick}
        title="Start a 30 min quick poll?"
        description="Opens a short poll that closes in 30 minutes."
        confirmText="Start"
        cancelText="Cancel"
        loading={calling}
        onCancel={()=> setConfirmQuick(false)}
        onConfirm={async()=>{ try { setCalling(true); await quickPoll(); } finally { setCalling(false); setConfirmQuick(false); } }}
      />
      <Confirm
        open={confirmClose}
        title="Close the poll now?"
        description="This will stop voting. Users cannot change their votes after close."
        confirmText="Close Poll"
        cancelText="Cancel"
        variant="warning"
        loading={calling}
        onCancel={()=> setConfirmClose(false)}
        onConfirm={async()=>{ 
          if (!poll) return;
          try { 
            setCalling(true); 
            await (await import('firebase/firestore')).updateDoc(doc(db,'polls',poll.id), { state:'closed' }); 
          } finally { 
            setCalling(false); 
            setConfirmClose(false); 
          } 
        }}
      />
      <Confirm
        open={confirmTerminate}
        title="Terminate poll?"
        description="Sets state to terminated immediately (any stage). Voting & payments stop. This does not delete existing data but hides the poll from users."
        confirmText="Terminate"
        cancelText="Cancel"
        variant="danger"
        loading={calling}
        onCancel={()=> setConfirmTerminate(false)}
        onConfirm={async()=>{
          if (!poll) return; try {
            setCalling(true);
            const { updateDoc, doc: docFn, collection: coll, addDoc } = await import('firebase/firestore');
            await updateDoc(docFn(db,'polls',poll.id), { state:'terminated', terminatedAt: Date.now() });
            try {
              // rollback any shortage cover withdrawals tied to this poll for today
              const { httpsCallable } = await import('firebase/functions');
              const { functionsClient: fnsClient } = await import('../lib/firebase');
              const rb = httpsCallable(fnsClient, 'rollbackPollWithdrawals');
              await rb({ pollId: poll.id });
            } catch {/* ignore rollback errors */}
            try { await addDoc(coll(db,'audit_logs'), { type:'poll_terminated', pollId: poll.id, at: Date.now() }); } catch {}
          } finally { setCalling(false); setConfirmTerminate(false); }
        }}
      />
    </div>
  );
};
