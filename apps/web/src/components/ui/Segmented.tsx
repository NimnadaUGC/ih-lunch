import React from 'react';

export const Segmented: React.FC<{ value:string; onChange:(v:string)=>void; options:{ value:string; label:string }[]; className?:string }> = ({ value, onChange, options, className='' }) => {
  return (
    <div className={`inline-flex items-center gap-1 rounded-full border border-white/20 bg-white/10 p-1 backdrop-blur-md ${className}`}>
      {options.map(opt => (
        <button
          key={opt.value}
          onClick={()=>onChange(opt.value)}
          className={`px-4 h-8 rounded-full text-[12px] font-medium transition duration-200 ease-liquid ${
            value===opt.value
              ? 'bg-white/80 text-slate-900 shadow-[0_14px_28px_-18px_rgba(15,23,42,0.55)]'
              : 'text-slate-200/80 hover:bg-white/16 hover:text-white'
          }`}
        >{opt.label}</button>
      ))}
    </div>
  );
};

export default Segmented;
