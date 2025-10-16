import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { auth } from '../lib/firebase';
import { useAuthRole } from '../lib/auth';
import { Wallet } from 'lucide-react';
import Confirm from './ui/Confirm';

export const FundsWidget: React.FC = () => {
  const user = auth.currentUser;
  const { role } = useAuthRole(user as any);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [status, setStatus] = useState<string|null>(null);
  const [loading, setLoading] = useState(false);
  const [ask, setAsk] = useState(false);
  if (!user) return null;
  if (role !== 'manager' && role !== 'admin') return null;
  const submit = async () => {
    if (!amount || !note) return;
    setAsk(true);
  };
  return (
    <div className="mt-6 border rounded p-4 bg-white space-y-3">
      <h4 className="font-medium text-sm">Pool Withdrawal</h4>
      <input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount" className="border rounded px-2 py-1 text-sm w-full" />
      <input type="text" value={note} onChange={e=>setNote(e.target.value)} placeholder="Reason" className="border rounded px-2 py-1 text-sm w-full" />
  <button disabled={loading || !amount || !note} onClick={submit} className="px-3 py-1 bg-rose-600 text-white rounded text-sm disabled:opacity-40 inline-flex items-center gap-2">
        <Wallet className="h-3.5 w-3.5"/> Withdraw
      </button>
      {status && <p className="text-xs text-slate-500">{status}</p>}
      <Confirm
        open={ask}
        title={`Withdraw Rs. ${amount}?`}
        description={note ? `Reason: ${note}` : undefined}
        confirmText="Withdraw"
        cancelText="Cancel"
        variant="danger"
        loading={loading}
        onCancel={()=> setAsk(false)}
        onConfirm={async()=>{
          setLoading(true); setStatus(null);
          try {
            const fn = httpsCallable(functionsClient, 'createWithdrawal');
            await fn({ amount: Number(amount), note });
            setStatus('Recorded'); setAmount(''); setNote('');
          } catch (e:any) { setStatus(e.message || 'Error'); }
          finally { setLoading(false); setAsk(false); }
        }}
      />
    </div>
  );
};