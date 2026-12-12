import React, { createContext, forwardRef, useCallback, useContext, useEffect, useId, useState } from 'react';
import { createPortal } from 'react-dom';
import { clsx } from 'clsx';
import { AlertCircle, Check, ChevronDown, ChevronLeft, ChevronRight, Info, Loader2, Search, X } from 'lucide-react';
import { ATTENDANCE_LABELS, LEAVE_STATUS_TONES, attendanceTone, initialsOf, toTitle } from '../lib/format';
import type { Tone } from '../lib/format';

export const cx = clsx;

/* ------------------------------- Buttons ------------------------------- */

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger' | 'soft';
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  full?: boolean;
};

const btnSizes = { sm: 'h-9 px-3 text-[13px]', md: 'h-10 px-4 text-sm', lg: 'h-11 px-5 text-[15px]' };
const btnVariants = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  soft: 'btn-soft',
};

export function Button({ variant = 'primary', size = 'md', loading, full, className, children, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={cx(btnVariants[variant], btnSizes[size], full && 'w-full', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading && <Loader2 className="h-4 w-4 animate-spin" />}
      {children}
    </button>
  );
}

export function IconButton({
  className,
  label,
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { label: string }) {
  return (
    <button
      aria-label={label}
      title={label}
      className={cx(
        'inline-flex h-9 w-9 items-center justify-center rounded-xl text-slate-500 transition hover:bg-slate-100 hover:text-slate-900 disabled:opacity-40',
        className
      )}
      {...rest}
    >
      {children}
    </button>
  );
}

/* -------------------------------- Inputs -------------------------------- */

type InputProps = React.InputHTMLAttributes<HTMLInputElement> & { error?: boolean; icon?: React.ReactNode };
export const Input = forwardRef<HTMLInputElement, InputProps>(function Input({ className, error, icon, ...rest }, ref) {
  if (icon) {
    return (
      <div className="relative">
        <span className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400">{icon}</span>
        <input ref={ref} className={cx('field pl-10', error && 'field-error', className)} {...rest} />
      </div>
    );
  }
  return <input ref={ref} className={cx('field', error && 'field-error', className)} {...rest} />;
});

export const Textarea = forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement> & { error?: boolean }>(
  function Textarea({ className, error, ...rest }, ref) {
    return <textarea ref={ref} className={cx('field min-h-[96px] resize-y', error && 'field-error', className)} {...rest} />;
  }
);

export const Select = forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement> & { error?: boolean }>(
  function Select({ className, error, children, ...rest }, ref) {
    return (
      <div className="relative">
        <select ref={ref} className={cx('field appearance-none pr-9', error && 'field-error', className)} {...rest}>
          {children}
        </select>
        <ChevronDown className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      </div>
    );
  }
);

export function Field({
  label,
  error,
  hint,
  required,
  htmlFor,
  className,
  children,
}: {
  label?: string;
  error?: string;
  hint?: string;
  required?: boolean;
  htmlFor?: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <div className={className}>
      {label && (
        <label className="label" htmlFor={htmlFor}>
          {label} {required && <span className="text-rose-500">*</span>}
        </label>
      )}
      {children}
      {error ? (
        <p className="mt-1.5 flex items-center gap-1 text-[12px] font-medium text-rose-600">
          <AlertCircle className="h-3.5 w-3.5" /> {error}
        </p>
      ) : hint ? (
        <p className="mt-1.5 text-[12px] text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

export function SearchInput({
  value,
  onChange,
  placeholder = 'Search…',
  className,
  onClear,
}: {
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  onClear?: () => void;
}) {
  return (
    <div className={cx('relative', className)}>
      <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
      <input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className="field pl-10 pr-9"
      />
      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            onClear?.();
          }}
          className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          aria-label="Clear search"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      )}
    </div>
  );
}

export function Toggle({
  checked,
  onChange,
  label,
  description,
  disabled,
}: {
  checked: boolean;
  onChange: (v: boolean) => void;
  label?: string;
  description?: string;
  disabled?: boolean;
}) {
  const id = useId();
  return (
    <div className="flex items-start justify-between gap-4">
      {(label || description) && (
        <div>
          {label && (
            <label htmlFor={id} className="text-sm font-medium text-slate-800">
              {label}
            </label>
          )}
          {description && <p className="mt-0.5 text-[12.5px] leading-5 text-slate-500">{description}</p>}
        </div>
      )}
      <button
        id={id}
        type="button"
        role="switch"
        aria-checked={checked}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cx(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50',
          checked ? 'bg-brand-600' : 'bg-slate-300'
        )}
      >
        <span
          className={cx(
            'inline-block h-4.5 w-4.5 transform rounded-full bg-white shadow transition-transform',
            'h-[18px] w-[18px]',
            checked ? 'translate-x-[22px]' : 'translate-x-[3px]'
          )}
        />
      </button>
    </div>
  );
}

/* --------------------------------- Cards --------------------------------- */

export function Card({ className, children, ...rest }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cx('card', className)} {...rest}>
      {children}
    </div>
  );
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  bodyClassName,
  icon,
}: {
  title?: React.ReactNode;
  description?: React.ReactNode;
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
  bodyClassName?: string;
  icon?: React.ReactNode;
}) {
  return (
    <section className={cx('card', className)}>
      {(title || action) && (
        <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 px-5 py-4">
          <div className="flex items-start gap-3">
            {icon && <div className="mt-0.5 rounded-xl bg-brand-50 p-2 text-brand-600">{icon}</div>}
            <div>
              {title && <h3 className="font-display text-[15px] font-semibold text-slate-900">{title}</h3>}
              {description && <p className="mt-0.5 text-[12.5px] text-slate-500">{description}</p>}
            </div>
          </div>
          {action && <div className="flex items-center gap-2">{action}</div>}
        </header>
      )}
      <div className={cx('p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

export function PageHeader({
  title,
  description,
  actions,
  eyebrow,
  children,
}: {
  title: string;
  description?: string;
  actions?: React.ReactNode;
  eyebrow?: string;
  children?: React.ReactNode;
}) {
  return (
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
      <div>
        {eyebrow && <p className="mb-1 text-[11px] font-semibold uppercase tracking-[0.14em] text-brand-600">{eyebrow}</p>}
        <h1 className="font-display text-[26px] font-semibold leading-tight text-slate-900 sm:text-[30px]">{title}</h1>
        {description && <p className="mt-1.5 max-w-2xl text-[13.5px] leading-6 text-slate-500">{description}</p>}
        {children}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

/* -------------------------------- Badges --------------------------------- */

const toneClasses: Record<Tone, string> = {
  green: 'bg-emerald-50 text-emerald-700 ring-emerald-600/15',
  amber: 'bg-amber-50 text-amber-700 ring-amber-600/20',
  red: 'bg-rose-50 text-rose-700 ring-rose-600/15',
  blue: 'bg-sky-50 text-sky-700 ring-sky-600/15',
  violet: 'bg-violet-50 text-violet-700 ring-violet-600/15',
  slate: 'bg-slate-100 text-slate-600 ring-slate-500/15',
  teal: 'bg-teal-50 text-teal-700 ring-teal-600/15',
};

const dotClasses: Record<Tone, string> = {
  green: 'bg-emerald-500',
  amber: 'bg-amber-500',
  red: 'bg-rose-500',
  blue: 'bg-sky-500',
  violet: 'bg-violet-500',
  slate: 'bg-slate-400',
  teal: 'bg-teal-500',
};

export function Badge({
  tone = 'slate',
  children,
  dot,
  className,
  size = 'md',
}: {
  tone?: Tone;
  children: React.ReactNode;
  dot?: boolean;
  className?: string;
  size?: 'sm' | 'md';
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1.5 rounded-full font-medium ring-1 ring-inset whitespace-nowrap',
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-[12px]',
        toneClasses[tone],
        className
      )}
    >
      {dot && <span className={cx('h-1.5 w-1.5 rounded-full', dotClasses[tone])} />}
      {children}
    </span>
  );
}

export function StatusBadge({ status, size }: { status?: string | null; size?: 'sm' | 'md' }) {
  if (!status) return null;
  const label = ATTENDANCE_LABELS[status] ?? toTitle(status);
  return (
    <Badge tone={attendanceTone(status)} dot size={size}>
      {label}
    </Badge>
  );
}

export function LeaveStatusBadge({ status }: { status: string }) {
  return (
    <Badge tone={LEAVE_STATUS_TONES[status] ?? 'slate'} dot>
      {toTitle(status)}
    </Badge>
  );
}

/* -------------------------------- Avatar --------------------------------- */

const avatarSizes = { xs: 'h-6 w-6 text-[10px]', sm: 'h-8 w-8 text-[11px]', md: 'h-10 w-10 text-[13px]', lg: 'h-12 w-12 text-[15px]', xl: 'h-20 w-20 text-2xl' };

export function Avatar({
  name,
  color = '#4f46e5',
  size = 'md',
  className,
  ring,
}: {
  name?: string | null;
  color?: string | null;
  size?: keyof typeof avatarSizes;
  className?: string;
  ring?: boolean;
}) {
  const parts = (name ?? '').trim().split(/\s+/);
  const initials = initialsOf(parts[0], parts[1]);
  return (
    <span
      className={cx(
        'inline-flex shrink-0 items-center justify-center rounded-full font-semibold text-white',
        avatarSizes[size],
        ring && 'ring-2 ring-white',
        className
      )}
      style={{ backgroundColor: color ?? '#4f46e5' }}
      title={name ?? undefined}
    >
      {initials}
    </span>
  );
}

export function AvatarStack({ people, max = 4 }: { people: Array<{ name: string; avatarColor?: string | null }>; max?: number }) {
  const shown = people.slice(0, max);
  return (
    <div className="flex items-center">
      {shown.map((p, i) => (
        <Avatar key={i} name={p.name} color={p.avatarColor} size="sm" ring className={i > 0 ? '-ml-2' : ''} />
      ))}
      {people.length > max && (
        <span className="-ml-2 inline-flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[11px] font-semibold text-slate-600 ring-2 ring-white">
          +{people.length - max}
        </span>
      )}
    </div>
  );
}

/* -------------------------------- Modal ---------------------------------- */

const modalSizes = { sm: 'max-w-md', md: 'max-w-lg', lg: 'max-w-2xl', xl: 'max-w-4xl', full: 'max-w-6xl' };

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = 'md',
  dismissible = true,
}: {
  open: boolean;
  onClose: () => void;
  title?: React.ReactNode;
  description?: React.ReactNode;
  children: React.ReactNode;
  footer?: React.ReactNode;
  size?: keyof typeof modalSizes;
  dismissible?: boolean;
}) {
  const titleId = useId();
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && dismissible) onClose();
    };
    document.addEventListener('keydown', onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.style.overflow = prev;
    };
  }, [open, dismissible, onClose]);

  if (!open) return null;
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-end justify-center p-0 sm:items-center sm:p-6">
      <div
        className="absolute inset-0 bg-ink-950/45 backdrop-blur-[2px] animate-fade-in"
        onClick={() => dismissible && onClose()}
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        className={cx(
          'relative z-10 w-full overflow-hidden rounded-t-2xl bg-white shadow-pop animate-slide-up sm:rounded-2xl',
          modalSizes[size]
        )}
      >
        {(title || description) && (
          <div className="flex items-start justify-between gap-4 border-b border-slate-100 px-5 py-4 sm:px-6">
            <div>
              <h2 id={titleId} className="font-display text-[17px] font-semibold text-slate-900">
                {title}
              </h2>
              {description && <p className="mt-1 text-[13px] text-slate-500">{description}</p>}
            </div>
            {dismissible && (
              <IconButton label="Close" onClick={onClose} className="-mr-1 -mt-1">
                <X className="h-4.5 w-4.5" />
              </IconButton>
            )}
          </div>
        )}
        <div className="max-h-[75vh] overflow-y-auto px-5 py-5 sm:px-6">{children}</div>
        {footer && <div className="flex flex-wrap justify-end gap-2 border-t border-slate-100 bg-slate-50/60 px-5 py-3.5 sm:px-6">{footer}</div>}
      </div>
    </div>,
    document.body
  );
}

export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'danger',
  loading,
}: {
  open: boolean;
  onClose: () => void;
  onConfirm: () => void;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  tone?: 'danger' | 'primary';
  loading?: boolean;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      title={title}
      size="sm"
      dismissible={!loading}
      footer={
        <>
          <Button variant="secondary" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone === 'danger' ? 'danger' : 'primary'} onClick={onConfirm} loading={loading}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="text-[13.5px] leading-6 text-slate-600">{message}</div>
    </Modal>
  );
}

/* --------------------------------- Tabs ---------------------------------- */

export function Tabs({
  items,
  value,
  onChange,
  className,
}: {
  items: Array<{ key: string; label: string; count?: number }>;
  value: string;
  onChange: (key: string) => void;
  className?: string;
}) {
  return (
    <div className={cx('flex gap-1 overflow-x-auto border-b border-slate-200 no-scrollbar', className)}>
      {items.map((item) => {
        const active = item.key === value;
        return (
          <button
            key={item.key}
            onClick={() => onChange(item.key)}
            className={cx(
              'relative whitespace-nowrap px-3.5 py-2.5 text-[13.5px] font-medium transition-colors',
              active ? 'text-brand-700' : 'text-slate-500 hover:text-slate-800'
            )}
          >
            <span className="flex items-center gap-2">
              {item.label}
              {item.count !== undefined && (
                <span
                  className={cx(
                    'rounded-full px-1.5 py-0.5 text-[10.5px] font-semibold',
                    active ? 'bg-brand-100 text-brand-700' : 'bg-slate-100 text-slate-500'
                  )}
                >
                  {item.count}
                </span>
              )}
            </span>
            {active && <span className="absolute inset-x-2 -bottom-px h-0.5 rounded-full bg-brand-600" />}
          </button>
        );
      })}
    </div>
  );
}

/* ------------------------------- Table bits ------------------------------- */

export function Table({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div className="table-wrap">
      <table className={cx('data-table', className)}>{children}</table>
    </div>
  );
}

export function Pagination({
  page,
  totalPages,
  total,
  pageSize,
  onChange,
}: {
  page: number;
  totalPages: number;
  total: number;
  pageSize: number;
  onChange: (page: number) => void;
}) {
  if (total === 0) return null;
  const from = (page - 1) * pageSize + 1;
  const to = Math.min(total, page * pageSize);
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-100 px-4 py-3">
      <p className="text-[12.5px] text-slate-500">
        Showing <span className="font-semibold text-slate-700">{from}</span>–<span className="font-semibold text-slate-700">{to}</span> of{' '}
        <span className="font-semibold text-slate-700">{total}</span>
      </p>
      <div className="flex items-center gap-1">
        <Button variant="secondary" size="sm" disabled={page <= 1} onClick={() => onChange(page - 1)}>
          <ChevronLeft className="h-4 w-4" /> Prev
        </Button>
        <span className="px-2 text-[12.5px] font-medium text-slate-600">
          {page} / {totalPages}
        </span>
        <Button variant="secondary" size="sm" disabled={page >= totalPages} onClick={() => onChange(page + 1)}>
          Next <ChevronRight className="h-4 w-4" />
        </Button>
      </div>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact,
}: {
  icon?: React.ReactNode;
  title: string;
  description?: string;
  action?: React.ReactNode;
  compact?: boolean;
}) {
  return (
    <div className={cx('flex flex-col items-center justify-center px-6 text-center', compact ? 'py-8' : 'py-14')}>
      {icon && <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">{icon}</div>}
      <p className="text-sm font-semibold text-slate-800">{title}</p>
      {description && <p className="mt-1 max-w-sm text-[13px] leading-5 text-slate-500">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={cx('skeleton', className)} />;
}

export function TableSkeleton({ rows = 5, cols = 5 }: { rows?: number; cols?: number }) {
  return (
    <div className="divide-y divide-slate-100">
      {Array.from({ length: rows }).map((_, r) => (
        <div key={r} className="flex items-center gap-4 px-4 py-4">
          {Array.from({ length: cols }).map((_, c) => (
            <Skeleton key={c} className={cx('h-4', c === 0 ? 'w-1/4' : 'flex-1')} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={cx('h-5 w-5 animate-spin text-brand-600', className)} />;
}

export function PageLoader() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center">
      <Spinner className="h-6 w-6" />
    </div>
  );
}

/* -------------------------------- Stats ---------------------------------- */

const statTones: Record<string, { bg: string; text: string }> = {
  brand: { bg: 'bg-brand-50', text: 'text-brand-600' },
  green: { bg: 'bg-emerald-50', text: 'text-emerald-600' },
  amber: { bg: 'bg-amber-50', text: 'text-amber-600' },
  red: { bg: 'bg-rose-50', text: 'text-rose-600' },
  violet: { bg: 'bg-violet-50', text: 'text-violet-600' },
  sky: { bg: 'bg-sky-50', text: 'text-sky-600' },
  slate: { bg: 'bg-slate-100', text: 'text-slate-600' },
};

export function StatCard({
  label,
  value,
  hint,
  icon,
  tone = 'brand',
  onClick,
  className,
}: {
  label: string;
  value: React.ReactNode;
  hint?: React.ReactNode;
  icon?: React.ReactNode;
  tone?: keyof typeof statTones;
  onClick?: () => void;
  className?: string;
}) {
  const t = statTones[tone];
  return (
    <div
      onClick={onClick}
      className={cx('card p-4 sm:p-5', onClick && 'cursor-pointer transition hover:-translate-y-0.5 hover:shadow-lift', className)}
    >
      <div className="flex items-start justify-between gap-3">
        <p className="text-[12.5px] font-medium text-slate-500">{label}</p>
        {icon && <div className={cx('flex h-9 w-9 items-center justify-center rounded-xl', t.bg, t.text)}>{icon}</div>}
      </div>
      <p className="stat-number mt-2.5">{value}</p>
      {hint && <div className="mt-1.5 text-[12px] text-slate-500">{hint}</div>}
    </div>
  );
}

export function Progress({ value, tone = 'brand', className }: { value: number; tone?: string; className?: string }) {
  const tones: Record<string, string> = {
    brand: 'bg-brand-600',
    green: 'bg-emerald-500',
    amber: 'bg-amber-500',
    red: 'bg-rose-500',
    sky: 'bg-sky-500',
    violet: 'bg-violet-500',
  };
  return (
    <div className={cx('h-1.5 w-full overflow-hidden rounded-full bg-slate-100', className)}>
      <div
        className={cx('h-full rounded-full transition-all', tones[tone] ?? tones.brand)}
        style={{ width: `${Math.max(0, Math.min(100, value))}%` }}
      />
    </div>
  );
}

/* -------------------------------- Alerts --------------------------------- */

const alertTones = {
  info: { wrap: 'bg-sky-50 border-sky-200 text-sky-800', icon: <Info className="h-4 w-4 text-sky-600" /> },
  warning: { wrap: 'bg-amber-50 border-amber-200 text-amber-900', icon: <AlertCircle className="h-4 w-4 text-amber-600" /> },
  error: { wrap: 'bg-rose-50 border-rose-200 text-rose-800', icon: <AlertCircle className="h-4 w-4 text-rose-600" /> },
  success: { wrap: 'bg-emerald-50 border-emerald-200 text-emerald-800', icon: <Check className="h-4 w-4 text-emerald-600" /> },
};

export function Alert({
  tone = 'info',
  title,
  children,
  className,
}: {
  tone?: keyof typeof alertTones;
  title?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const t = alertTones[tone];
  return (
    <div className={cx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-[13px] leading-5', t.wrap, className)}>
      <span className="mt-0.5 shrink-0">{t.icon}</span>
      <div>
        {title && <p className="font-semibold">{title}</p>}
        {children}
      </div>
    </div>
  );
}

/* ------------------------------- Key/value ------------------------------- */

export function InfoRow({ label, value, className }: { label: string; value: React.ReactNode; className?: string }) {
  return (
    <div className={cx('flex items-start justify-between gap-4 py-2.5', className)}>
      <span className="shrink-0 text-[12.5px] text-slate-500">{label}</span>
      <span className="text-right text-[13px] font-medium text-slate-800">{value || '—'}</span>
    </div>
  );
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
}: {
  options: Array<{ value: T; label: string }>;
  value: T;
  onChange: (v: T) => void;
  size?: 'sm' | 'md';
}) {
  return (
    <div className="inline-flex rounded-xl bg-slate-100 p-1">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={cx(
            'rounded-lg font-medium transition',
            size === 'sm' ? 'px-2.5 py-1 text-[12px]' : 'px-3 py-1.5 text-[13px]',
            value === o.value ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500 hover:text-slate-800'
          )}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/* ------------------------------- Dropdown -------------------------------- */

export function Dropdown({
  trigger,
  children,
  align = 'right',
  className,
}: {
  trigger: (props: { open: boolean; toggle: () => void }) => React.ReactNode;
  children: (props: { close: () => void }) => React.ReactNode;
  align?: 'left' | 'right';
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  const close = useCallback(() => setOpen(false), []);
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);
  return (
    <div className={cx('relative', className)} ref={ref}>
      {trigger({ open, toggle: () => setOpen((v) => !v) })}
      {open && (
        <div
          className={cx(
            'absolute z-40 mt-2 min-w-[220px] overflow-hidden rounded-xl border border-slate-200 bg-white p-1.5 shadow-pop animate-slide-up',
            align === 'right' ? 'right-0' : 'left-0'
          )}
        >
          {children({ close })}
        </div>
      )}
    </div>
  );
}

/* ------------------------------ Empty icons ------------------------------ */

export const EmptyIcon = ({ icon: Icon }: { icon: React.ComponentType<{ className?: string }> }) => (
  <Icon className="h-5 w-5" />
);

/* ------------------------------ Form context ----------------------------- */

type FormErrors = Record<string, string>;
const FormErrorsContext = createContext<FormErrors>({});
export const FormErrorsProvider = FormErrorsContext.Provider;
export const useFieldError = (name: string) => useContext(FormErrorsContext)[name];
