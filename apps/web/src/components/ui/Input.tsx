import React from 'react';

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  left?: React.ReactNode;
  right?: React.ReactNode;
}

const Input = React.forwardRef<HTMLInputElement, InputProps>(({ className = '', left, right, ...rest }, ref) => {
  return (
    <div className={`flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 h-10 focus-within:ring-2 focus-within:ring-emerald-600 ${className}`}>
      {left && <span className="text-slate-500 shrink-0">{left}</span>}
      <input ref={ref} className="outline-none border-none bg-transparent text-sm w-full placeholder:text-slate-400" {...rest} />
      {right && <span className="text-slate-500 shrink-0">{right}</span>}
    </div>
  );
});

Input.displayName = 'Input';
export default Input;
