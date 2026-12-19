import {t} from '../../i18n';
import { useEffect, useId, useRef, type MouseEvent, type ReactNode, type SyntheticEvent } from 'react';

export type ConfirmDialogVariant = 'default' | 'warning' | 'danger';

export interface ConfirmDialogProps {
  open: boolean;
  title: string;
  message: ReactNode;
  confirmLabel?: string;
  cancelLabel?: string | null;
  variant?: ConfirmDialogVariant;
  loading?: boolean;
  confirmDisabled?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * Diálogo modal de confirmación reutilizable basado en el elemento nativo <dialog>.
 * Gestiona foco inicial en la acción de cancelar, cierre con Escape y restauración de foco.
 */
export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirmar',
  cancelLabel = 'Cancelar',
  variant = 'default',
  loading = false,
  confirmDisabled = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const cancelButtonRef = useRef<HTMLButtonElement>(null);
  const confirmButtonRef = useRef<HTMLButtonElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const titleId = useId();
  const messageId = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) {
      return;
    }

    if (open) {
      if (!dialog.open) {
        previousFocusRef.current =
          document.activeElement instanceof HTMLElement ? document.activeElement : null;
        dialog.showModal();
      }
      const frame = requestAnimationFrame(() => {
        (cancelButtonRef.current ?? confirmButtonRef.current)?.focus();
      });
      return () => cancelAnimationFrame(frame);
    }

    if (dialog.open) {
      dialog.close();
    }

    const previous = previousFocusRef.current;
    previousFocusRef.current = null;
    if (previous && previous.isConnected) {
      previous.focus();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    return () => {
      if (dialog?.open) {
        dialog.close();
      }
    };
  }, []);

  const handleCancel = (event: SyntheticEvent<HTMLDialogElement>) => {
    event.preventDefault();
    if (!loading) {
      onCancel();
    }
  };

  const handleBackdropClick = (event: MouseEvent<HTMLDialogElement>) => {
    if (!loading && event.target === dialogRef.current) {
      onCancel();
    }
  };

  const confirmClassName =
    variant === 'danger'
      ? 'confirm-dialog-confirm confirm-dialog-confirm-danger'
      : variant === 'warning'
        ? 'confirm-dialog-confirm confirm-dialog-confirm-warning'
        : 'primary confirm-dialog-confirm';

  return (
    <dialog
      ref={dialogRef}
      className="confirm-dialog"
      aria-labelledby={titleId}
      aria-describedby={messageId}
      aria-modal="true"
      aria-busy={loading}
      onCancel={handleCancel}
      onClick={handleBackdropClick}
    >
      <div className="confirm-dialog-panel">
        <h2 id={titleId} className="confirm-dialog-title">
          <span aria-hidden="true" className={'confirm-dialog-symbol '+variant}><span className="material-symbols-outlined">{variant==='default'?'info':'warning'}</span></span><span>{t(title)}</span>
        </h2>
        <div id={messageId} className="confirm-dialog-message">
          {typeof message==='string'?t(message):message}
          {confirmDisabled&&<p role="status">{t('El envío no está disponible. Revisa el estado de conexión y vuelve al formulario.')}</p>}
        </div>
        <div className="confirm-dialog-actions">
          {cancelLabel !== null && <button
            ref={cancelButtonRef}
            type="button"
            className="btn-cancel confirm-dialog-cancel"
            disabled={loading}
            onClick={onCancel}
          >
            {t(cancelLabel)}
          </button>}
          <button
            ref={confirmButtonRef}
            type="button"
            className={confirmClassName}
            disabled={loading||confirmDisabled}
            onClick={onConfirm}
          >
            {t(loading ? 'Procesando…' : confirmLabel)}
          </button>
        </div>
      </div>
    </dialog>
  );
}
