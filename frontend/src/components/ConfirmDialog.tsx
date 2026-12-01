"use client";

import React from "react";

interface ConfirmDialogProps {
  open: boolean;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  danger = true,
  loading = false,
  onConfirm,
  onCancel,
}: ConfirmDialogProps) {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-dialog-title"
    >
      <div className="tm-panel-elevated w-full max-w-md p-6 shadow-2xl">
        <div className="tm-kicker text-ember mb-2">Security Confirmation Required</div>
        <h3 id="confirm-dialog-title" className="tm-headline text-lg font-semibold mb-2">
          {title}
        </h3>
        <p className="text-sm text-stone-muted leading-relaxed mb-6">{description}</p>
        <div className="flex flex-wrap justify-end gap-3">
          <button
            type="button"
            className="tm-btn-secondary"
            onClick={onCancel}
            disabled={loading}
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            className={danger ? "tm-btn-danger" : "tm-btn-primary"}
            onClick={onConfirm}
            disabled={loading}
          >
            {loading ? "Processing..." : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}
