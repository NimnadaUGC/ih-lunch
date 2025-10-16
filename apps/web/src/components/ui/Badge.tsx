import React from 'react';

export interface BadgeProps extends React.HTMLAttributes<HTMLSpanElement> {
  tone?: 'neutral' | 'success' | 'warn' | 'danger' | 'info';
  size?: 'sm' | 'xs';
}

const toneClasses: Record<string,string> = {
  neutral: 'bg-slate-200 text-slate-700',
  success: 'bg-emerald-100 text-emerald-700',
  warn: 'bg-amber-100 text-amber-700',
  danger: 'bg-rose-100 text-rose-700',
  info: 'bg-indigo-100 text-indigo-700'
};
const sizeClasses: Record<string,string> = {
  sm: 'px-2 py-0.5 text-[11px] rounded-md',
  xs: 'px-1.5 py-0.5 text-[10px] rounded'
};

export const Badge: React.FC<BadgeProps> = ({ tone='neutral', size='sm', className='', children, ...rest }) => (
  <span className={`${toneClasses[tone]} ${sizeClasses[size]} font-medium inline-flex items-center gap-1 leading-none ${className}`} {...rest}>{children}</span>
);

export default Badge;
