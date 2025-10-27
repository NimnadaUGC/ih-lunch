import React from 'react';

export const Card: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className='', children, ...rest }) => (
  <div className={`card p-4 ${className}`} {...rest}>{children}</div>
);

export const CardHeader: React.FC<{ title?: React.ReactNode; subtitle?: string; actions?: React.ReactNode; className?:string }> = ({ title, subtitle, actions, className='' }) => (
  <div className={`flex items-start gap-3 mb-3 ${className}`}>
    <div className="flex-1 min-w-0">
      {title && <h3 className="font-semibold text-sm tracking-tight leading-tight text-white drop-shadow">{title}</h3>}
      {subtitle && <p className="text-[11px] text-slate-300/90 mt-0.5 leading-snug">{subtitle}</p>}
    </div>
    {actions && <div className="flex-shrink-0 flex items-center gap-2">{actions}</div>}
  </div>
);

export const CardFooter: React.FC<React.HTMLAttributes<HTMLDivElement>> = ({ className='', children, ...rest }) => (
  <div className={`mt-3 pt-3 border-t border-white/12 ${className}`} {...rest}>{children}</div>
);

export default Card;
