import type { ButtonHTMLAttributes } from 'react';

const LOOK = {
  plain: 'border border-line-strong bg-panel text-ink',
  main: 'border-0 bg-accent text-paper',
  danger: 'border border-line-strong bg-panel text-danger',
};

export function Button({ look = 'plain', className = '', ...props }: ButtonHTMLAttributes<HTMLButtonElement> & { look?: keyof typeof LOOK }) {
  return (
    <button
      type="button"
      {...props}
      className={`inline-flex min-h-11 min-w-11 items-center justify-center gap-1.5 rounded-md px-3.5 py-1.5 text-base font-semibold disabled:opacity-50 ${LOOK[look]} ${className}`}
    />
  );
}
