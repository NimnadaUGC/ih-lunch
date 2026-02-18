import React from 'react';
import { Card } from './ui/Card';
import { computeCalc, type CalcResult } from '../lib/calc';

interface Props {
  brought: number; shared: number; single: number; ratio?: number; dateLabel?: string; minsLeft?: number; state?: string; appliedSharedPackets?: number; lockedPackets?: number; calc?: Partial<CalcResult> | null;
}

export const PollCard: React.FC<Props> = ({ brought, shared, single, ratio = 1.45, dateLabel, minsLeft, state, appliedSharedPackets, lockedPackets, calc }) => {
  const fallback = computeCalc(brought, shared, single, ratio);
  const c = {
    ...fallback,
    ...(calc || {}),
    totalPacketsToOrder: Number(calc?.totalPacketsToOrder ?? fallback.totalPacketsToOrder),
  };
  const orderedPackets = typeof appliedSharedPackets === 'number' ? (appliedSharedPackets + Number(lockedPackets || 0) + single) : c.totalPacketsToOrder;
  const statusTone = (() => {
    switch (state) {
      case 'closed': return 'bg-slate-300 text-slate-800';
      case 'ordered': return 'bg-sky-600 text-white';
      case 'en_route': return 'bg-indigo-600 text-white';
      case 'delivered': return 'bg-emerald-700 text-white';
      case 'closing_soon': return 'bg-amber-600 text-white';
      case 'open':
      default: return 'bg-emerald-600 text-white';
    }
  })();
  const statusText = (() => {
    if (state==='ordered') return 'order placed';
    if (state==='en_route') return 'on the way';
    if (state==='delivered') return 'delivered';
    if (state==='closed') return 'closed';
    // open or closing_soon
    return typeof minsLeft === 'number' ? `open · ${minsLeft===0? 'closing now' : `${minsLeft}m left`}` : 'open';
  })();
  const totalVotes = Math.max(0, brought + shared + single);
  const pct = (v:number) => totalVotes>0 ? Math.round((v/totalVotes)*100) : 0;
  const Bar: React.FC<{ label:string; value:number; color:string }>=({label,value,color})=> (
    <div className="space-y-1">
      <div className="flex items-center text-xs sm:text-[13px]">
        <span className="font-medium text-slate-700">{label}</span>
        <span className="ml-auto text-slate-500">{value}{totalVotes>0? ` · ${pct(value)}%`: ''}</span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
        <div className={`h-full ${color}`} style={{ width: `${pct(value)}%` }} />
      </div>
    </div>
  );
  return (
    <Card className="space-y-3">
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <h2 className="font-semibold text-base tracking-tight">Today&apos;s Poll</h2>
          {dateLabel && <span className="text-[11px] text-slate-500">{dateLabel}</span>}
        </div>
        {state && (
          <span className={`ml-auto text-[11px] px-2 py-0.5 rounded-full ${statusTone}`}>
            {statusText}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs sm:text-sm">
        <div><p className="font-medium">Brought</p><p>{brought}</p></div>
        <div><p className="font-medium">Shared</p><p>{shared}</p></div>
        <div><p className="font-medium">Single</p><p>{single}</p></div>
      </div>
      <div className="space-y-2">
        <Bar label="brought" value={brought} color="bg-emerald-400" />
        <Bar label="shared" value={shared} color="bg-sky-400" />
        <Bar label="single" value={single} color="bg-violet-400" />
      </div>
      <div className="text-sm sm:text-base text-slate-800 flex items-center gap-2">
  <span className="font-medium">{['ordered','en_route','delivered'].includes(state||'') ? 'Ordered packets' : 'Packets to order'}</span>
  <span className="inline-flex items-center justify-center rounded-md px-2.5 py-1 text-white bg-slate-900 text-lg sm:text-xl font-semibold">{['ordered','en_route','delivered'].includes(state||'') ? orderedPackets : c.totalPacketsToOrder}</span>
      </div>
    </Card>
  );
};
