import React from 'react';

export interface SelectProps extends React.SelectHTMLAttributes<HTMLSelectElement> {
  left?: React.ReactNode;
}

const Select = React.forwardRef<HTMLSelectElement, SelectProps>(({ className = '', left, children, ...rest }, ref) => {
  return (
    <div className={`flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 h-10 ${className}`}>
      {left && <span className="text-slate-500 shrink-0">{left}</span>}
      <select ref={ref} className="outline-none border-none bg-transparent text-sm w-full" {...rest}>
        {children}
      </select>
    </div>
  );
});

Select.displayName = 'Select';
export default Select;
