import React, { useEffect, useState } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db, auth } from '../lib/firebase';
import { Card } from './ui/Card';
import { Button } from './ui/Button';

interface VoteDoc { choice:'brought'|'shared'|'single'; category?:string|null; quantity?: number | null; updatedAt?:number }

export const MyResponse: React.FC<{ pollId: string }> = ({ pollId }) => {
  const [vote, setVote] = useState<VoteDoc | null>(null);
  useEffect(()=> {
    const uid = auth.currentUser?.uid;
    if (!uid) return;
    const ref = doc(db,'polls', pollId, 'votes', uid);
    return onSnapshot(ref, snap => setVote(snap.exists()? (snap.data() as any) : null));
  }, [pollId]);
  if (!vote) return null;
  return (
    <Card className="space-y-2">
      <div className="flex items-center gap-2">
        <div className="text-sm font-medium">My response</div>
        <div className={`ml-auto text-[12px] px-2 py-1 rounded-full ${vote.choice==='brought' ? 'bg-emerald-600 text-white' : vote.choice==='shared' ? 'bg-sky-600 text-white' : 'bg-slate-800 text-white'}`}>
          {vote.choice}{vote.category? ` · ${vote.category}`:''}{vote.quantity && vote.quantity>1? ` × ${vote.quantity}`:''}
        </div>
      </div>
    </Card>
  );
};

export default MyResponse;
