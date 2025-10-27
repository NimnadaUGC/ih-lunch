import React from 'react';
import { Card } from './ui/Card';
import { computeCalc } from '../lib/calc';

interface Props {
  brought: number; shared: number; single: number; ratio?: number; dateLabel?: string; minsLeft?: number; state?: string; appliedSharedPackets?: number;
}

export const PollCard: React.FC<Props> = ({ brought, shared, single, ratio = 1.45, dateLabel, minsLeft, state, appliedSharedPackets }) => {
  const c = computeCalc(brought, shared, single, ratio);
  const orderedPackets = typeof appliedSharedPackets === 'number' ? (appliedSharedPackets + single) : c.totalPacketsToOrder;
  const statusTone = (() => {
    switch (state) {
      case 'closed': return 'border border-white/25 bg-white/16 text-slate-200';
      case 'ordered': return 'border border-sky-400/40 bg-sky-500/20 text-sky-100';
      case 'en_route': return 'border border-indigo-400/40 bg-indigo-500/20 text-indigo-100';
      case 'delivered': return 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-100';
      case 'closing_soon': return 'border border-amber-400/40 bg-amber-500/20 text-amber-100';
      case 'open':
      default: return 'border border-emerald-400/40 bg-emerald-500/20 text-emerald-100';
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
      <div className="flex items-center text-xs sm:text-[13px] text-slate-200/80">
        <span className="font-medium capitalize">{label}</span>
        <span className="ml-auto text-slate-300/70">{value}{totalVotes>0? ` · ${pct(value)}%`: ''}</span>
      </div>
      <div className="h-2.5 w-full rounded-full bg-white/12 overflow-hidden">
        <div className={`h-full ${color} transition-all duration-300 ease-liquid rounded-full`} style={{ width: `${pct(value)}%` }} />
      </div>
    </div>
  );
  return (
    <Card className="space-y-3 glass-tone-sky">
      <div className="flex items-center gap-2">
        <div className="flex flex-col">
          <h2 className="font-semibold text-base tracking-tight text-white drop-shadow">Today&apos;s Poll</h2>
          {dateLabel && <span className="text-[11px] text-slate-300/70">{dateLabel}</span>}
        </div>
        {state && (
          <span className={`ml-auto text-[11px] px-3 py-1 rounded-full tracking-wide uppercase ${statusTone}`}>
            {statusText}
          </span>
        )}
      </div>
      <div className="grid grid-cols-3 gap-2 text-center text-xs sm:text-sm text-slate-200/80">
        <div><p className="font-medium text-white">Brought</p><p>{brought}</p></div>
        <div><p className="font-medium text-white">Shared</p><p>{shared}</p></div>
        <div><p className="font-medium text-white">Single</p><p>{single}</p></div>
      </div>
      <div className="space-y-2">
        <Bar label="brought" value={brought} color="bg-gradient-to-r from-emerald-400/90 to-teal-300/90" />
        <Bar label="shared" value={shared} color="bg-gradient-to-r from-sky-400/90 to-cyan-300/90" />
        <Bar label="single" value={single} color="bg-gradient-to-r from-violet-400/90 to-fuchsia-400/90" />
      </div>
      <div className="text-sm sm:text-base text-slate-200/90 flex items-center gap-3">
        <span className="font-medium text-white">{['ordered','en_route','delivered'].includes(state||'') ? 'Ordered packets' : 'Packets to order'}</span>
        <span className="inline-flex items-center justify-center rounded-2xl border border-white/20 bg-white/15 px-3 py-1.5 text-lg sm:text-xl font-semibold text-white shadow-[0_18px_36px_-18px_rgba(15,23,42,0.6)]">
          {['ordered','en_route','delivered'].includes(state||'') ? orderedPackets : c.totalPacketsToOrder}
        </span>
      </div>
    </Card>
  );
};
