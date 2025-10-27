import React from 'react';
import { AdminShops } from '../components/AdminShops';
import { AdminSettings } from '../components/AdminSettings';
import { AdminUsers } from '../components/AdminUsers';
import { AdminAudit } from '../components/AdminAudit';
import { Segmented } from '../components/ui/Segmented';
import { Shield } from 'lucide-react';

export const AdminPage: React.FC = () => {
  const [tab, setTab] = React.useState<'shops'|'settings'|'users'|'logs'>('shops');
  return (
    <div className="space-y-6 py-6">
      <div className="glass-panel glass-tone-slate p-5 flex items-center justify-between gap-3">
        <h1 className="text-xl font-semibold tracking-tight flex items-center gap-2 text-white"><Shield className="h-5 w-5"/> Admin Console</h1>
      </div>
      <div className="glass-toolbar glass-tone-sky flex items-center justify-center">
        <Segmented
          value={tab}
          onChange={(v)=> setTab(v as any)}
          options={[
            { value:'shops', label:'Shops' },
            { value:'settings', label:'Settings' },
            { value:'users', label:'Users' },
            { value:'logs', label:'Logs' },
          ]}
        />
      </div>

      <div className="space-y-5">
        {tab==='shops' && <AdminShops />}
        {tab==='settings' && <AdminSettings />}
        {tab==='users' && <AdminUsers />}
        {tab==='logs' && <AdminAudit />}
      </div>
    </div>
  );
};
