import React from 'react';

type Props = {
  src?: string | null;
  name?: string | null;
  className?: string;
  size?: number; // px
};

function initials(from?: string | null) {
  if (!from) return '?';
  const parts = from.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return from.slice(0, 1).toUpperCase();
  const first = parts[0][0] || '';
  const last = parts.length > 1 ? parts[parts.length - 1][0] : '';
  return (first + last).toUpperCase();
}

export const Avatar: React.FC<Props> = ({ src, name, className, size }) => {
  const [failed, setFailed] = React.useState(false);
  const dimension = size ? { width: size, height: size } : undefined;
  // Normalize Google photo URLs to request a small size to reduce 429s
  const normalizedSrc = React.useMemo(() => {
    if (!src) return null;
    try {
      const desired = Math.max(24, Math.min(128, size || 48));
      const srcStr = String(src);
      // Many Google profile images end with "=s96-c" or similar size suffix; others accept ?sz=###
      if (srcStr.includes('googleusercontent.com')) {
        // Strategy 1: Replace existing size suffix (=s96-c or =s96)
        const suffixRe = /(=s)(\d+)(-c)?(\?.*)?$/;
        if (suffixRe.test(srcStr)) {
          // Remove any existing query params after the suffix, then normalize
          const base = srcStr.replace(/\?.*$/, '');
          return base.replace(/(=s)\d+(-c)?/, `$1${desired}$2`);
        }
        // Strategy 2: If no size suffix, try adding it (safest for Google)
        if (!srcStr.includes('?')) {
          return srcStr + `=s${desired}-c`;
        }
        // Strategy 3: If query params exist, try to normalize them
        try {
          const u = new URL(srcStr, window.location.origin);
          // Remove conflicting size params
          u.searchParams.delete('s');
          u.searchParams.delete('sz');
          // Add normalized size
          u.searchParams.set('sz', String(desired));
          return u.toString();
        } catch {
          // Fallback: use original
          return srcStr;
        }
      }
      return srcStr;
    } catch { 
      return src as any;
    }
  }, [src, size]);

  if (normalizedSrc && !failed) {
    return (
      <img
        src={normalizedSrc}
        alt={name || 'avatar'}
        loading="lazy"
        referrerPolicy="no-referrer"
        crossOrigin="anonymous"
        className={className || 'h-8 w-8 rounded-full object-cover'}
        style={dimension}
        onError={() => setFailed(true)}
      />
    );
  }
  return (
    <div
      className={className || 'h-8 w-8 rounded-full'}
      style={{
        ...dimension,
        background:
          'linear-gradient(135deg, rgba(203,213,225,1) 0%, rgba(226,232,240,1) 100%)',
        color: '#334155',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: size ? Math.max(10, Math.floor(size / 3.2)) : 10,
        fontWeight: 700,
      }}
      aria-label={name || 'avatar'}
      title={name || ''}
    >
      {initials(name)}
    </div>
  );
};

export default Avatar;
