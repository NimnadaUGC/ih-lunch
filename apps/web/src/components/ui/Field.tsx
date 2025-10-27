import React from 'react';

export const Field: React.FC<{ label?: React.ReactNode; hint?: string; right?: React.ReactNode; className?: string; } & React.HTMLAttributes<HTMLDivElement>> = ({ label, hint, right, className='', children, ...rest }) => (
  <div className={`flex flex-col gap-1 ${className}`} {...rest}>
    <div className="flex items-center justify-between">
      {label && <span className="text-[12px] text-slate-200/90 font-medium">{label}</span>}
      {right && <span className="text-[11px] text-slate-300/80">{right}</span>}
    </div>
    {children}
    {hint && <span className="text-[11px] text-slate-300/70">{hint}</span>}
  </div>
);

export default Field;
