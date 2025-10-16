import React from 'react';

type Size = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const sizeToClass: Record<Size, string> = {
  xs: 'h-4 w-4',
  sm: 'h-6 w-6',
  md: 'h-10 w-10',
  lg: 'h-16 w-16',
  xl: 'h-24 w-24',
};

export const AppIcon: React.FC<{
  size?: Size;
  className?: string;
  rounded?: boolean;
  animatePulse?: boolean;
  title?: string;
}> = ({ size = 'sm', className = '', rounded = true, animatePulse = false, title = 'IdeaHub Lunch' }) => {
  const cls = `${sizeToClass[size]} ${rounded ? 'rounded-lg' : ''} ${animatePulse ? 'animate-pulse' : ''} ${className}`.trim();
  return (
    <img
      srcSet="/icons/icon-192.png 192w, /icons/icon-512.png 512w"
      sizes="(max-width: 640px) 32px, 48px"
      src="/icons/icon.png"
      alt={title}
      title={title}
      className={cls}
      loading="lazy"
      decoding="async"
    />
  );
};

export default AppIcon;
