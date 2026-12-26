import type { ButtonHTMLAttributes } from 'react';
import { Icon, type IconName } from './icons';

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

export function RoundButton({ icon, name, on, large, onClick }: { icon: IconName; name: string; on?: boolean; large?: boolean; onClick: () => void }) {
  return (
    <button type="button" className={`flex shrink-0 items-center justify-center rounded-full border ${large ? 'h-[80px] w-[80px] short:h-[64px] short:w-[64px]' : 'h-[48px] w-[48px]'} ${on ? 'border-danger bg-danger text-paper' : large ? 'border-accent bg-accent text-paper' : 'border-line-strong bg-panel text-ink'}`} aria-label={name} title={name} onClick={onClick}>
      <Icon name={icon} size={large ? 36 : 22} />
    </button>
  );
}
