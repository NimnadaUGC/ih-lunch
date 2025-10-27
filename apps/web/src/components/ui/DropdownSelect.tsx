import React, { useCallback, useEffect, useRef, useState } from 'react';

export interface DropdownOption { value:string; label:string; disabled?:boolean }
export interface DropdownSelectProps {
  value?: string;
  onChange?: (v:string)=>void;
  options: DropdownOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  size?: 'sm'|'md';
  ariaLabel?: string;
}

// Lightweight custom dropdown (replaces native <select>) with keyboard + outside click handling.
const DropdownSelect: React.FC<DropdownSelectProps> = ({ value, onChange, options, placeholder='Select…', disabled, className='', size='md', ariaLabel }) => {
  const [open, setOpen] = useState(false);
  const btnRef = useRef<HTMLButtonElement|null>(null);
  const listRef = useRef<HTMLDivElement|null>(null);
  const [focusIndex, setFocusIndex] = useState<number>(()=> Math.max(0, options.findIndex(o=>o.value===value)));

  const close = useCallback(()=> setOpen(false), []);
  const toggle = useCallback(()=> { if (disabled) return; setOpen(o=>!o); }, [disabled]);

  // Outside click
  useEffect(()=>{
    if (!open) return;
    const handler = (e:MouseEvent) => {
      if (!btnRef.current || !listRef.current) return;
      if (btnRef.current.contains(e.target as any)) return;
      if (listRef.current.contains(e.target as any)) return;
      close();
    };
    document.addEventListener('mousedown', handler);
    return ()=> document.removeEventListener('mousedown', handler);
  }, [open, close]);

  // Keyboard nav
  useEffect(()=>{
    if (!open) return;
    const handler = (e:KeyboardEvent) => {
      if (e.key==='Escape') { e.preventDefault(); close(); return; }
      if (e.key==='ArrowDown') { e.preventDefault(); setFocusIndex(i=> Math.min(options.length-1, i+1)); }
      if (e.key==='ArrowUp') { e.preventDefault(); setFocusIndex(i=> Math.max(0, i-1)); }
      if (e.key==='Enter' || e.key===' ') { e.preventDefault(); const opt = options[focusIndex]; if (opt && !opt.disabled) { onChange?.(opt.value); close(); } }
    };
    document.addEventListener('keydown', handler);
    return ()=> document.removeEventListener('keydown', handler);
  }, [open, options, focusIndex, close, onChange]);

  useEffect(()=> { if (!open) return; setFocusIndex(Math.max(0, options.findIndex(o=>o.value===value))); }, [open, value, options]);

  const selected = options.find(o=>o.value===value);
  const baseHeight = size==='sm'? 'h-9 px-4 text-[12px]' : 'h-11 px-4 text-sm';
  return (
    <div className={`relative ${className}`} aria-label={ariaLabel}>
      <button ref={btnRef} type="button" onClick={toggle} disabled={disabled}
        className={`w-full inline-flex items-center justify-between rounded-2xl border ${disabled
          ? 'border-white/10 bg-white/8 text-slate-400 cursor-not-allowed opacity-60'
          : 'border-white/15 bg-white/12 text-slate-100 hover:bg-white/18 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/50'
        } ${baseHeight} backdrop-blur-md transition duration-200 ease-liquid`}
      >
        <span className="truncate text-left w-full">{selected? selected.label : <span className="text-slate-300/70">{placeholder}</span>}</span>
        <svg className={`ml-2 h-4 w-4 text-slate-200/70 transition-transform ${open? 'rotate-180':''}`} viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="1.5"><path d="M5 8l5 5 5-5" strokeLinecap="round" strokeLinejoin="round"/></svg>
      </button>
      {open && (
        <div ref={listRef} className="absolute z-40 mt-2 w-full rounded-3xl border border-white/15 bg-white/12 p-1.5 shadow-glass backdrop-blur-xl max-h-64 overflow-auto animate-fade-in">
          {options.map((o,i)=> {
            const active = value===o.value;
            const focused = i===focusIndex;
            return (
              <button
                type="button"
                key={o.value}
                disabled={o.disabled}
                onClick={()=> { if (o.disabled) return; onChange?.(o.value); close(); }}
                className={`w-full text-left rounded-2xl px-3.5 py-2 text-[13px] flex items-center gap-2 transition duration-150 ${
                  o.disabled? 'text-slate-400/70 cursor-not-allowed'
                  : active? 'bg-white/70 text-slate-900 shadow-[0_18px_30px_-20px_rgba(15,23,42,0.55)]'
                  : focused? 'bg-white/16 text-white'
                  : 'text-slate-100 hover:bg-white/12'
                }`}
              >
                {active && (
                  <svg className="h-4 w-4 shrink-0 text-emerald-500" viewBox="0 0 20 20" fill="none" stroke="currentColor" strokeWidth="2"><path d="M5 11l3 3 7-8" strokeLinecap="round" strokeLinejoin="round"/></svg>
                )}
                <span className="truncate">{o.label}</span>
              </button>
            );
          })}
          {options.length===0 && (
            <div className="text-[12px] text-slate-200/70 px-3 py-2">No options</div>
          )}
        </div>
      )}
    </div>
  );
};

export default DropdownSelect;
