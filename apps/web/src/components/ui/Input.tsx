import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  left?: React.ReactNode;
  right?: React.ReactNode;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className = '', left, right, ...rest }, ref) => {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-white/15 bg-white/12 px-4 h-11 backdrop-blur-md transition focus-within:border-white/30 focus-within:bg-white/18 focus-within:shadow-[0_12px_30px_-18px_rgba(148,163,184,0.45)] ${className}`}>
      {left && <span className="text-slate-200/80 shrink-0">{left}</span>}
      <input ref={ref} className="w-full border-none bg-transparent text-sm text-slate-100 placeholder:text-slate-300/60 outline-none" {...rest} />
      {right && <span className="text-slate-200/70 shrink-0">{right}</span>}
    </div>
  );
});

Input.displayName = 'Input';
export default Input;
