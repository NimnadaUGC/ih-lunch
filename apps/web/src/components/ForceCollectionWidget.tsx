import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { PiggyBank } from 'lucide-react';
import Confirm from './ui/Confirm';

const ForceCollectionWidget: React.FC = () => {
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('Force Collection');
  const [msg, setMsg] = useState<string| null>(null);
  const [loading, setLoading] = useState(false);
  const [ask, setAsk] = useState(false);
  const submit = async () => {
    if (!amount) return;
    setAsk(true);
  };
  return (
    <div className="mt-4 border rounded p-4 bg-white space-y-3">
      <h4 className="font-medium text-sm">Force Pool Collection</h4>
      <input type="number" value={amount} onChange={e=>setAmount(e.target.value)} className="border rounded px-2 py-1 w-full text-sm" placeholder="Amount" />
      <input type="text" value={note} onChange={e=>setNote(e.target.value)} className="border rounded px-2 py-1 w-full text-sm" placeholder="Note" />
  <button disabled={loading || !amount} onClick={submit} className="px-3 py-1 rounded bg-indigo-600 text-white text-sm inline-flex items-center gap-2"><PiggyBank className="h-3.5 w-3.5"/> {loading? '...' : 'Add Collection'}</button>
      <Confirm
        open={ask}
        title={`Add collection Rs. ${amount}?`}
        description={note ? `Note: ${note}` : undefined}
        confirmText="Add Collection"
        cancelText="Cancel"
        variant="primary"
        loading={loading}
        onCancel={()=> setAsk(false)}
        onConfirm={async()=>{
          setLoading(true); setMsg(null);
          try {
            const fn = httpsCallable(functionsClient, 'createForceCollection');
            await fn({ amount: Number(amount), note });
            setMsg('Recorded'); setAmount('');
          } catch (e:any) { setMsg(e.message||'Error'); }
          finally { setLoading(false); setAsk(false); }
        }}
      />
      {msg && <div className="text-[11px] text-slate-500">{msg}</div>}
    </div>
  );
};

export default ForceCollectionWidget;
