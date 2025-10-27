import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  left?: React.ReactNode;
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className = '', left, children, ...rest }, ref) => {
  return (
    <div className={`flex items-center gap-3 rounded-2xl border border-white/15 bg-white/12 px-4 h-11 backdrop-blur-md transition focus-within:border-white/30 focus-within:bg-white/18 ${className}`}>
      {left && <span className="text-slate-200/80 shrink-0">{left}</span>}
      <select ref={ref} className="outline-none border-none bg-transparent text-sm w-full text-slate-100" {...rest}>
        {children}
      </select>
    </div>
  );
});

Select.displayName = 'Select';
export default Select;
