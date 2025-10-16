import React, { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Button } from './Button';

type Variant = 'primary' | 'danger' | 'secondary' | 'warning';

export interface ConfirmProps {
  open: boolean;
  title: string;
  description?: string;
  confirmText?: string;
  cancelText?: string;
  variant?: Variant;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export const Confirm: React.FC<ConfirmProps> = ({
  open,
  title,
  description,
  confirmText = 'OK',
  cancelText = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}) => {
  // Close on Escape when the dialog is open to avoid violating hook rules.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onCancel]);

  if (!open) return null;

  const overlay = (
    <div
      className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/60"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-2xl shadow-xl w-full max-w-sm p-4 mx-3"
        onClick={(e)=>e.stopPropagation()}
      >
        <h3 className="text-base font-semibold">{title}</h3>
        {description && <p className="mt-2 text-[12px] text-slate-600">{description}</p>}
        <div className="mt-4 flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onCancel} disabled={loading}>{cancelText}</Button>
          <Button
            variant={
              variant==='danger' ? 'danger' :
              variant==='warning' ? 'warning' : 'primary'
            }
            size="sm"
            onClick={onConfirm}
            loading={loading}
          >{confirmText}</Button>
        </div>
      </div>
    </div>
  );

  const root = typeof document !== 'undefined' ? document.body : null;
  return root ? createPortal(overlay, root) : overlay;
};

export default Confirm;
