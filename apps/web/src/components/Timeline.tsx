import React from 'react';
import { CheckCircle2, Clock3, Lock, ShoppingBag, Truck, CircleDot } from 'lucide-react';

const ORDER: string[] = ['open','closing_soon','closed','ordered','en_route','delivered'];
const LABEL: Record<string,string> = {
  open: 'Open',
  closing_soon: 'Closing Soon',
  closed: 'Closed',
  ordered: 'Ordered',
  en_route: 'En Route',
  delivered: 'Delivered'
};

export const Timeline: React.FC<{ state?: string; openTime?: number; closeTime?: number; compact?: boolean }> = ({ state, openTime, closeTime, compact }) => {
  const idx = state ? ORDER.indexOf(state) : -1;
  // In compact mode, show a sliding window of 3 stages with the current one highlighted in the middle (when possible)
  let stages = ORDER;
  if (compact) {
    if (idx === -1) {
      stages = ['open','closing_soon','closed'];
    } else {
      const prev = Math.max(0, idx - 1);
      const next = Math.min(ORDER.length - 1, idx + 1);
      const start = Math.max(0, Math.min(prev, ORDER.length - 3));
      stages = ORDER.slice(start, start + 3);
    }
  }
  const Icon = (s: string, isCurrent: boolean, done: boolean) => {
    const cn = isCurrent
      ? 'text-emerald-300 drop-shadow'
      : done
        ? 'text-emerald-200/80'
        : 'text-slate-300/70';
    switch (s) {
      case 'open': return <CircleDot className={`h-5 w-5 ${cn}`} />;
      case 'closing_soon': return <Clock3 className={`h-5 w-5 ${cn}`} />;
      case 'closed': return <Lock className={`h-5 w-5 ${cn}`} />;
      case 'ordered': return <ShoppingBag className={`h-5 w-5 ${cn}`} />;
      case 'en_route': return <Truck className={`h-5 w-5 ${cn}`} />;
      case 'delivered': return <CheckCircle2 className={`h-5 w-5 ${cn}`} />;
      default: return <CircleDot className={`h-5 w-5 ${cn}`} />;
    }
  };

  return (
    <div className="space-y-2">
      {/* Horizontal stepper on medium+ screens */}
  <ol className="hidden sm:flex items-center gap-4 text-[11px] tracking-wide">
        {stages.map((s,i) => {
          const globalIndex = ORDER.indexOf(s);
          const isCurrent = idx === globalIndex;
          const done = idx > globalIndex;
          const labelClass = isCurrent
            ? 'text-white font-semibold'
            : (done ? 'text-emerald-200/80' : 'text-slate-300/70');
          const iconWrap = isCurrent
            ? 'bg-gradient-to-br from-emerald-400/40 to-emerald-500/25 ring-emerald-300/70 shadow-[0_14px_28px_-18px_rgba(16,185,129,0.6)]'
            : (done ? 'bg-emerald-500/15 ring-emerald-300/50' : 'bg-white/10 ring-white/15 backdrop-blur-sm');
          return (
            <li key={s} className="flex items-center gap-4">
              <div className={`inline-flex items-center gap-4 ${labelClass}`}>
                <span className={`inline-flex shrink-0 items-center justify-center h-6 w-6 rounded-full ring-2 ${iconWrap} ${isCurrent? 'scale-110' : ''}`}>
                  {Icon(s, isCurrent, done)}
                </span>
                <span className={`leading-tight ${isCurrent ? 'bg-emerald-500/20 border border-emerald-300/40 rounded-full px-2 py-0.5 text-emerald-100' : ''}`}>{LABEL[s]}</span>
              </div>
              {i<stages.length-1 && <span className={`w-8 h-px ${done? 'bg-emerald-300/60':'bg-white/18'}`}></span>}
            </li>
          );
        })}
      </ol>

      {/* Vertical/multi-line stepper on small screens */}
      <ol className="sm:hidden relative border-s-2 border-white/15 pl-6 space-y-6 text-[12px]">
        {stages.map((s) => {
          const globalIndex = ORDER.indexOf(s);
          const isCurrent = idx === globalIndex;
          const done = idx > globalIndex;
          const labelClass = isCurrent
            ? 'text-white font-semibold'
            : (done ? 'text-emerald-200/80' : 'text-slate-300/70');
          const iconWrap = isCurrent
            ? 'bg-gradient-to-br from-emerald-400/40 to-emerald-500/25 ring-emerald-300/70 shadow-[0_14px_28px_-18px_rgba(16,185,129,0.6)]'
            : (done ? 'bg-emerald-500/15 ring-emerald-300/50' : 'bg-white/10 ring-white/15 backdrop-blur-sm');
          return (
            <li key={s} className="relative flex items-center gap-5">
              <span className={`absolute -start-[18px] top-1/2 -translate-y-1/2 rounded-full h-7 w-7 grid place-items-center ring-2 ${iconWrap} ${isCurrent? 'scale-110' : ''}`}>
                {Icon(s, isCurrent, done)}
              </span>
              <div className={`ps-6 leading-5 ${labelClass}`}>
                <span className={`${isCurrent ? 'bg-emerald-500/20 border border-emerald-300/40 px-2 py-0.5 rounded-full text-emerald-100' : ''}`}>{LABEL[s]}</span>
              </div>
            </li>
          );
        })}
      </ol>

      {!compact && (openTime || closeTime) && (
        <div className="mt-4 text-[11px] text-slate-300/70">
          {openTime && <span>Open: {new Date(openTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}</span>}
          {openTime && closeTime && <span> · </span>}
          {closeTime && <span>Close: {new Date(closeTime).toLocaleTimeString([], { hour:'2-digit', minute:'2-digit' })}</span>}
        </div>
      )}
    </div>
  );
};
