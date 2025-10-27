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
  primary: 'bg-gradient-to-r from-emerald-400/90 via-emerald-300/90 to-emerald-400/80 text-emerald-950 shadow-[0_18px_38px_-20px_rgba(16,185,129,0.75)] hover:from-emerald-400 hover:to-emerald-300 hover:-translate-y-0.5',
  secondary: 'bg-white/14 text-white border border-white/25 backdrop-blur-sm hover:bg-white/20 hover:-translate-y-0.5',
  warning: 'bg-gradient-to-r from-amber-400/90 to-amber-500/90 text-slate-900 shadow-[0_16px_32px_-18px_rgba(245,158,11,0.6)] hover:from-amber-400 hover:to-amber-400/90 hover:-translate-y-0.5',
  danger: 'bg-gradient-to-r from-rose-500/85 via-rose-500/75 to-rose-400/80 text-white shadow-[0_18px_38px_-20px_rgba(244,63,94,0.7)] hover:-translate-y-0.5 hover:from-rose-500 hover:to-rose-400',
  outline: 'border border-white/30 text-white backdrop-blur-sm hover:bg-white/12',
  subtle: 'bg-white/8 text-slate-100 backdrop-blur-sm hover:bg-white/14'
};

const sizeClasses: Record<string,string> = {
  sm: 'h-8 px-4 text-[11px]',
  md: 'h-10 px-5 text-sm',
  lg: 'h-12 px-6 text-base'
};

export const Button: React.FC<ButtonProps> = ({
  variant='primary', size='md', loading=false, disabled, className='', iconLeft, iconRight, children, full, ...rest
}) => {
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full font-semibold tracking-tight tap transition duration-200 ease-liquid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300/60 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-60 ${variantClasses[variant]} ${sizeClasses[size]} ${full? 'w-full':''} ${className}`}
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
