"use client";

import { AlertIcon, CheckIcon, InfoIcon, XIcon } from "@/components/icons";

export type ToastVariant = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  message: string;
  variant: ToastVariant;
}

interface ToastStackProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export function ToastStack({ toasts, onDismiss }: ToastStackProps) {
  return (
    <div className="toast-stack" aria-live="polite" aria-atomic="false">
      {toasts.map((toast) => (
        <div key={toast.id} className={`toast is-${toast.variant}`}>
          <span className="toast-icon" aria-hidden="true">
            {toast.variant === "success" ? (
              <CheckIcon size={15} />
            ) : toast.variant === "error" ? (
              <AlertIcon size={15} />
            ) : (
              <InfoIcon size={15} />
            )}
          </span>
          <p>{toast.message}</p>
          <button
            type="button"
            className="toast-close"
            onClick={() => onDismiss(toast.id)}
            aria-label="Fechar aviso"
          >
            <XIcon size={13} />
          </button>
        </div>
      ))}
    </div>
  );
}
