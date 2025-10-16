import React, { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, setDoc, addDoc, serverTimestamp } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import Field from './ui/Field';
import Input from './ui/Input';
import Button from './ui/Button';
import { Settings as SettingsIcon, Bell, AlarmClock, Truck, CheckCircle2 } from 'lucide-react';

export const AdminSettings: React.FC = () => {
  const [data, setData] = useState<any>(null);
  const [initial, setInitial] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [msg, setMsg] = useState('');
  const ref = doc(db,'settings','global');
  useEffect(()=> {
    (async () => {
      const snap = await getDoc(ref);
      const d = snap.exists()? snap.data(): {};
      setData(d);
      setInitial(d);
      setLoading(false);
    })();
  }, []);
  const save = async () => {
    await setDoc(ref, data, { merge:true });
    try { // best-effort audit (backend also logs via trigger)
      await addDoc(collection(db,'audit_logs'), { type:'settings_update', note:'bulk_save', by: auth.currentUser?.uid || null, at: serverTimestamp() });
    } catch {}
    setInitial(data);
    setMsg('Settings saved');
    window.setTimeout(()=> setMsg(''), 2000);
  };
  if (loading) return <p className="text-sm">Loading settings…</p>;
  const isDirty = JSON.stringify(data||{}) !== JSON.stringify(initial||{});
  return (
    <div className="space-y-4 mt-6 max-w-2xl">
      <h3 className="font-semibold text-lg tracking-tight flex items-center gap-2"><SettingsIcon className="h-5 w-5"/> Global Settings</h3>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={<span className="inline-flex items-center gap-1"><AlarmClock className="h-4 w-4"/> Poll Open Time (HH:MM)</span>}>
          <Input value={data.pollOpenTime||''} onChange={e=>setData({...data, pollOpenTime:e.target.value})} placeholder="08:30" />
        </Field>
        <Field label={<span className="inline-flex items-center gap-1"><AlarmClock className="h-4 w-4"/> Poll Close Time (HH:MM)</span>}>
          <Input value={data.pollCloseTime||''} onChange={e=>setData({...data, pollCloseTime:e.target.value})} placeholder="11:30" />
        </Field>
      </div>
      <Field label="Poll Active Days" hint="Tap to toggle (Mon–Sun)">
        <div className="flex flex-wrap gap-2">
          {['Sun','Mon','Tue','Wed','Thu','Fri','Sat'].map((d,i) => {
            const val = String(i);
            const list:string[] = data.pollDaysOfWeek || [];
            const active = list.includes(val);
            return (
              <button key={d} type="button" onClick={()=>{
                const next = active ? list.filter((x:string)=>x!==val) : [...list, val];
                setData({...data, pollDaysOfWeek: next});
              }} className={`px-3 py-1 rounded-full text-[12px] ${active? 'bg-emerald-600 text-white':'bg-slate-100 text-slate-700'}`}>{d}</button>
            );
          })}
        </div>
      </Field>
      <Field label={<span className="inline-flex items-center gap-1"><Bell className="h-4 w-4"/> Reminder times</span>} hint="For non-voters (24h HH:MM)">
        <div className="flex flex-wrap gap-2 items-center">
          {(data.pollReminderTimes||[]).map((t:string, idx:number) => (
            <span key={idx} className="px-2 py-0.5 rounded-full bg-slate-200 text-[12px]">{t}
              <button className="ml-1 text-slate-600" onClick={()=>{
                const arr = [...(data.pollReminderTimes||[])]; arr.splice(idx,1); setData({...data, pollReminderTimes: arr});
              }}>×</button>
            </span>
          ))}
          <Input placeholder="10:15" className="h-8 px-2" onKeyDown={e=>{
            if (e.key==='Enter') {
              const val = (e.target as HTMLInputElement).value.trim(); if (!val) return;
              const arr = [...(data.pollReminderTimes||[]), val]; setData({...data, pollReminderTimes: arr}); (e.target as HTMLInputElement).value='';
            }
          }} />
          <span className="text-[11px] text-slate-500">Press Enter to add</span>
        </div>
      </Field>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={<span className="inline-flex items-center gap-1"><Bell className="h-4 w-4"/> Manager reminder (place order)</span>} hint="First alert (HH:MM)">
          <Input value={data.managerFirstReminderTime||''} onChange={e=>setData({...data, managerFirstReminderTime:e.target.value})} placeholder="11:45" />
        </Field>
        <Field label={<span className="inline-flex items-center gap-1"><Bell className="h-4 w-4"/> Manager final reminder</span>} hint="If not placed (HH:MM)">
          <Input value={data.managerFinalReminderTime||''} onChange={e=>setData({...data, managerFinalReminderTime:e.target.value})} placeholder="12:00" />
        </Field>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Field label={<span className="inline-flex items-center gap-1"><Truck className="h-4 w-4"/> Auto Enroute Time</span>} hint="If manager didn’t update (HH:MM)">
          <Input value={data.autoEnrouteTime||''} onChange={e=>setData({...data, autoEnrouteTime:e.target.value})} placeholder="12:30" />
        </Field>
        <Field label={<span className="inline-flex items-center gap-1"><CheckCircle2 className="h-4 w-4"/> Auto Delivered Time</span>} hint="If manager didn’t update (HH:MM)">
          <Input value={data.autoDeliveredTime||''} onChange={e=>setData({...data, autoDeliveredTime:e.target.value})} placeholder="13:00" />
        </Field>
      </div>
      <Field label="Adequacy Ratio" hint="People per shared packet baseline">
        <Input type="number" step="0.01" value={data.adequacyPeoplePerPacket||''} onChange={e=>setData({...data, adequacyPeoplePerPacket: parseFloat(e.target.value)})} placeholder="1.45" />
      </Field>
      <div className="flex gap-2 items-center">
        <Button onClick={save} size="sm" disabled={!isDirty}>Save</Button>
        {msg && <span className="text-[11px] text-emerald-700">{msg}</span>}
      </div>
      <p className="text-[11px] text-slate-400">Server timezone assumed: IST (UTC+5:30).</p>
    </div>
  );
};