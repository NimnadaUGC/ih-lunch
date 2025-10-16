import React from 'react';

export interface IconButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  tone?: 'neutral'|'success'|'danger'|'warning';
}

const tones: Record<string,string> = {
  neutral: 'text-slate-600 hover:bg-slate-100',
  success: 'text-emerald-600 hover:bg-emerald-50',
  danger: 'text-rose-600 hover:bg-rose-50',
  warning: 'text-amber-600 hover:bg-amber-50',
};

export const IconButton: React.FC<IconButtonProps> = ({ className='', tone='neutral', children, ...rest }) => (
  <button className={`h-9 w-9 grid place-items-center rounded-md ${tones[tone]} ${className}`} {...rest}>
    {children}
  </button>
);

export default IconButton;
