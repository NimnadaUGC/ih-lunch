import React from 'react';

export const Segmented: React.FC<{ value:string; onChange:(v:string)=>void; options:{ value:string; label:string }[]; className?:string }> = ({ value, onChange, options, className='' }) => {
  return (
    <div className={`inline-flex rounded-lg border border-slate-300 bg-white p-1 ${className}`}>
      {options.map(opt => (
        <button
          key={opt.value}
          onClick={()=>onChange(opt.value)}
          className={`px-3 h-8 rounded-md text-[12px] font-medium ${value===opt.value? 'bg-emerald-600 text-white':'text-slate-700 hover:bg-slate-100'}`}
        >{opt.label}</button>
      ))}
    </div>
  );
};

export default Segmented;
