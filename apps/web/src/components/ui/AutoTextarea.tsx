import React, { useLayoutEffect, useRef } from 'react';

type Props = React.TextareaHTMLAttributes<HTMLTextAreaElement> & {
  value: string;
};

function resize(el: HTMLTextAreaElement | null) {
  if (!el) return;
  el.style.height = '0px';
  el.style.height = el.scrollHeight + 'px';
}

export const AutoTextarea: React.FC<Props> = ({ value, className = '', ...rest }) => {
  const ref = useRef<HTMLTextAreaElement | null>(null);

  useLayoutEffect(() => { resize(ref.current); }, [value]);

  return (
    <textarea
      ref={ref}
      value={value}
      rows={2}
      className={`resize-none overflow-hidden ${className}`}
      onChange={(e) => { resize(e.currentTarget); rest.onChange?.(e); }}
      {...rest}
    />
  );
};

export default AutoTextarea;
