import React, { useEffect, useState } from 'react';
import { collection, onSnapshot, orderBy, query } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import Avatar from './ui/Avatar';

interface VoteDoc { id:string; choice:string; category?:string|null; email?:string|null; displayName?:string|null; photoURL?:string|null; updatedAt?:number; }

const choiceColors: Record<string,string> = {
  brought: 'bg-emerald-100 text-emerald-800 border-emerald-200',
  shared: 'bg-indigo-100 text-indigo-800 border-indigo-200',
  single: 'bg-slate-100 text-slate-800 border-slate-200'
};

export const VotesStream: React.FC<{ pollId: string; state?: string; finalizedAt?: number|null }> = ({ pollId, state, finalizedAt }) => {
  const [votes,setVotes] = useState<VoteDoc[]>([]);
  useEffect(()=> {
    const q = query(collection(db,'polls', pollId, 'votes'));
    return onSnapshot(q, snap => {
      const list: VoteDoc[] = [];
      snap.forEach(d => list.push({ id:d.id, ...(d.data() as any) }));
      // Sort newest first by updatedAt
      list.sort((a,b)=> (b.updatedAt||0) - (a.updatedAt||0));
      setVotes(list);
    });
  }, [pollId]);
  // If day is finalized (or delivered for a while), show a quiet empty state
  const now = Date.now();
  const recentlyFinalized = !!finalizedAt && (now - finalizedAt) < 15*60*1000; // 15 min
  const isFinished = state === 'delivered' && recentlyFinalized;
  if (isFinished) return <div className="text-[11px] text-slate-400">Day finalized. No more activity.</div>;
  if (!votes.length) return <div className="text-[11px] text-slate-400">No votes yet.</div>;
  const self = auth.currentUser?.uid;
  const counts = votes.reduce((acc:any,v)=>{ acc[v.choice]=(acc[v.choice]||0)+1; return acc; }, {} as Record<string,number>);
  const Chip: React.FC<{label:string; value:number; colorClass:string}> = ({label,value,colorClass}) => (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] border ${colorClass}`}>
      <span className="capitalize">{label}</span>
      <span className="font-semibold">{value||0}</span>
    </span>
  );
  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 flex-wrap">
        <Chip label="brought" value={counts.brought||0} colorClass="bg-emerald-50 text-emerald-800 border-emerald-200" />
        <Chip label="shared" value={counts.shared||0} colorClass="bg-indigo-50 text-indigo-800 border-indigo-200" />
        <Chip label="single" value={counts.single||0} colorClass="bg-slate-50 text-slate-800 border-slate-200" />
        <span className="ml-auto text-[10px] text-slate-500">{votes.length} response{votes.length===1?'':'s'}</span>
      </div>
      <div className="space-y-2 max-h-72 overflow-y-auto pr-1 custom-scrollbar">
      {votes.map(v => {
        const mine = v.id === self;
        const color = choiceColors[v.choice] || 'bg-slate-100 text-slate-800 border-slate-200';
        return (
          <div key={v.id} className={`flex ${mine? 'justify-end':'justify-start'}`}>
            {!mine && <Avatar src={v.photoURL || undefined} name={v.displayName || v.email || undefined} className="h-6 w-6 rounded-full mr-2 mt-1 object-cover" />}
            <div className={`rounded-2xl px-3 py-2 text-[11px] border shadow-sm max-w-[70%] leading-snug ${color} ${mine? 'rounded-br-sm':'rounded-bl-sm'} animate-fade-in`}> 
              <div className="font-semibold mb-0.5 truncate">{v.displayName || v.email || v.id}</div>
              <div className="flex gap-1 items-center flex-wrap">
                <span className="font-medium">{v.choice}</span>
                {v.category && <span className="opacity-70">• {v.category}</span>}
              </div>
              {v.updatedAt && <div className="mt-1 text-[9px] opacity-60 text-right">{new Date(v.updatedAt).toLocaleTimeString([], {hour:'2-digit', minute:'2-digit'})}</div>}
            </div>
            {mine && <Avatar src={v.photoURL || undefined} name={v.displayName || v.email || undefined} className="h-6 w-6 rounded-full ml-2 mt-1 object-cover" />}
          </div>
        );
      })}
      </div>
  </div>
  );
};

export default VotesStream;