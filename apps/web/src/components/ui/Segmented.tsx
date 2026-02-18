import React from 'react';

type SegmentedOption = { value: string; label: string };
type SegmentedProps = {
  value: string;
  onChange: (v: string) => void;
  options: SegmentedOption[];
  className?: string;
  itemClassName?: string;
  inactiveClassName?: string;
  activeClassName?: string;
  activeByValue?: Record<string, string>;
};

export const Segmented: React.FC<SegmentedProps> = ({
  value,
  onChange,
  options,
  className = '',
  itemClassName = '',
  inactiveClassName = 'text-slate-700 hover:bg-slate-100',
  activeClassName = 'bg-emerald-600 text-white',
  activeByValue = {},
}) => {
  return (
    <div className={`inline-flex rounded-lg border border-slate-300 bg-white p-1 ${className}`}>
      {options.map(opt => (
        <button
          key={opt.value}
          onClick={()=>onChange(opt.value)}
          className={`px-3 h-8 rounded-md text-[12px] font-medium transition-colors ${itemClassName} ${value===opt.value ? (activeByValue[opt.value] || activeClassName) : inactiveClassName}`}
        >{opt.label}</button>
      ))}
    </div>
  );
};

export default Segmented;
