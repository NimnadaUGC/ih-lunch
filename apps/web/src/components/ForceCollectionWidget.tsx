import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { PiggyBank } from 'lucide-react';
import Confirm from './ui/Confirm';
import Input from './ui/Input';
import { Button } from './ui/Button';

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
    <div className="glass-panel glass-tone-slate p-5 space-y-4 mt-4">
      <div>
        <h4 className="font-medium text-sm text-white">Force Pool Collection</h4>
        <p className="text-[11px] text-slate-200/75">Record a manual collection into the shared pool.</p>
      </div>
      <Input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount" />
      <Input type="text" value={note} onChange={e=>setNote(e.target.value)} placeholder="Note" />
      <Button disabled={loading || !amount} onClick={submit} size="sm" variant="secondary" full iconLeft={<PiggyBank className="h-4 w-4" />}>
        {loading? '...' : 'Add Collection'}
      </Button>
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
      {msg && <div className="glass-chip glass-chip-on-dark text-[11px]">{msg}</div>}
    </div>
  );
};

export default ForceCollectionWidget;
