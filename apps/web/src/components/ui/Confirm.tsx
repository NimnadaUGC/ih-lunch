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
    const body = document.body;
    const current = Number(body.dataset.modalCount || '0');
    const next = current + 1;
    body.dataset.modalCount = String(next);
    if (next > 0) body.classList.add('modal-open');

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onCancel();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      const latest = Number(document.body.dataset.modalCount || '0');
      const updated = Math.max(0, latest - 1);
      document.body.dataset.modalCount = String(updated);
      if (updated === 0) document.body.classList.remove('modal-open');
    };
  }, [open, onCancel]);

  if (!open) return null;

  const overlay = (
    <div
      className="modal-overlay"
      onClick={onCancel}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="glass-panel glass-tone-slate w-full max-w-sm p-5"
        onClick={(e)=>e.stopPropagation()}
      >
        <h3 className="text-base font-semibold text-white">{title}</h3>
        {description && <p className="mt-2 text-[12px] text-slate-200/80 leading-relaxed">{description}</p>}
        <div className="mt-5 flex justify-end gap-2">
          <Button variant="secondary" size="sm" onClick={onCancel} disabled={loading}>{cancelText}</Button>
          <Button
            variant={
              variant==='danger' ? 'danger' :
              variant==='warning' ? 'warning' :
              variant==='secondary' ? 'secondary' : 'primary'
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
