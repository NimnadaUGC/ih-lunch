import React from 'react';

export interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary' | 'danger' | 'outline' | 'subtle' | 'warning';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  iconLeft?: React.ReactNode;
  iconRight?: React.ReactNode;
  full?: boolean;
}

const variantClasses: Record<string,string> = {
  primary: 'bg-emerald-600 text-white hover:bg-emerald-500 disabled:bg-emerald-400',
  secondary: 'bg-slate-800 text-white hover:bg-slate-700 disabled:bg-slate-600',
  warning: 'bg-amber-500 text-white hover:bg-amber-400 disabled:bg-amber-300',
  danger: 'bg-rose-600 text-white hover:bg-rose-500 disabled:bg-rose-400',
  outline: 'border border-slate-300 text-slate-700 hover:bg-slate-50 disabled:opacity-60',
  subtle: 'bg-slate-100 text-slate-700 hover:bg-slate-200 disabled:opacity-60'
};

const sizeClasses: Record<string,string> = {
  sm: 'h-8 px-3 text-[11px]',
  md: 'h-9 px-3 text-sm',
  lg: 'h-11 px-5 text-base'
};

export const Button: React.FC<ButtonProps> = ({
  variant='primary', size='md', loading=false, disabled, className='', iconLeft, iconRight, children, full, ...rest
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-lg font-medium tracking-tight tap focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600 transition-colors ${variantClasses[variant]} ${sizeClasses[size]} ${full? 'w-full':''} ${className}`}
      disabled={disabled || loading}
      {...rest}
    >
      {iconLeft && <span className="shrink-0 grid place-items-center">{iconLeft}</span>}
      <span className="truncate">{loading ? '...' : children}</span>
      {iconRight && <span className="shrink-0 grid place-items-center">{iconRight}</span>}
    </button>
  );
};

export default Button;
