import React, { useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { functionsClient } from '../lib/firebase';
import { auth } from '../lib/firebase';
import { useAuthRole } from '../lib/auth';
import { Wallet } from 'lucide-react';
import Confirm from './ui/Confirm';
import Input from './ui/Input';
import { Button } from './ui/Button';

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
    <div className="glass-panel glass-tone-rose p-5 space-y-4">
      <div>
        <h4 className="font-medium text-sm text-white">Pool Withdrawal</h4>
        <p className="text-[11px] text-slate-200/75">Record withdrawals from the shared fund.</p>
      </div>
      <Input type="number" value={amount} onChange={e=>setAmount(e.target.value)} placeholder="Amount" />
      <Input type="text" value={note} onChange={e=>setNote(e.target.value)} placeholder="Reason" />
      <Button disabled={loading || !amount || !note} onClick={submit} variant="danger" size="sm" full iconLeft={<Wallet className="h-4 w-4" />}>
        Withdraw
      </Button>
      {status && <div className="glass-chip glass-chip-on-dark text-[11px]">{status}</div>}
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
