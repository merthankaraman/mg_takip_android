'use client';

import { useFormStatus } from 'react-dom';

/** Submit button for a vehicle command; shows a spinner while the action runs. */
export function CommandButton({
  children,
  pendingLabel = 'Gönderiliyor…',
  className = 'btn',
  confirm,
  disabled = false,
  title,
  ariaLabel,
}: {
  children: React.ReactNode;
  pendingLabel?: string;
  className?: string;
  confirm?: string;
  disabled?: boolean;
  title?: string;
  ariaLabel?: string;
}) {
  const { pending } = useFormStatus();
  return (
    <button
      type="submit"
      className={className}
      disabled={disabled || pending}
      aria-busy={pending}
      aria-label={ariaLabel}
      title={title}
      onClick={(event) => {
        if (confirm && !window.confirm(confirm)) event.preventDefault();
      }}
    >
      {pending ? (
        <>
          <span className="spinner" />
          {pendingLabel}
        </>
      ) : (
        children
      )}
    </button>
  );
}
