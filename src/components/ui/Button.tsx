import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Icon, type IconName } from './Icon';

type Variant = 'primary' | 'ghost' | 'danger' | 'subtle';
type Size = 'sm' | 'md';

const base =
  'inline-flex items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors active:translate-y-px disabled:cursor-not-allowed disabled:text-muted';
const variants: Record<Variant, string> = {
  primary: 'bg-ink text-[#131217] hover:bg-[#dedee0]',
  ghost: 'border border-line-strong text-ink hover:bg-hover',
  danger: 'border border-line-strong text-negative hover:bg-hover',
  subtle: 'text-ink-2 hover:bg-hover',
};
const sizes: Record<Size, string> = { sm: 'h-8 px-3.5 text-[13px]', md: 'h-9 px-4 text-sm' };

export function buttonClass(variant: Variant = 'ghost', size: Size = 'md', extra = '') {
  return `${base} ${variants[variant]} ${sizes[size]} ${extra}`;
}

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  icon?: IconName;
  loading?: boolean;
  children?: ReactNode;
}

export function Button({ variant = 'ghost', size = 'md', icon, loading, children, className = '', type = 'button', disabled, ...rest }: Props) {
  return (
    <button type={type} className={buttonClass(variant, size, className)} disabled={disabled || loading} aria-busy={loading || undefined} {...rest}>
      {loading ? <Spinner small /> : icon ? <Icon name={icon} size={size === 'sm' ? 14 : 16} strokeWidth={2.2} /> : null}
      {children}
    </button>
  );
}

export function LinkButton({ to, variant = 'ghost', size = 'md', icon, children, className = '' }: { to: string; variant?: Variant; size?: Size; icon?: IconName; children: ReactNode; className?: string }) {
  return (
    <Link to={to} className={buttonClass(variant, size, `no-underline ${className}`)} style={{ color: undefined }}>
      {icon && <Icon name={icon} size={size === 'sm' ? 14 : 16} strokeWidth={2.2} />}
      {children}
    </Link>
  );
}

export function Spinner({ small }: { small?: boolean }) {
  const s = small ? 14 : 22;
  return (
    <svg width={s} height={s} viewBox="0 0 24 24" className="animate-spin" aria-hidden="true">
      <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeOpacity=".25" strokeWidth="3" />
      <path d="M21 12a9 9 0 0 0-9-9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
