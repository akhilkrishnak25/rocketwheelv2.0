import React from 'react';

export function BrandLogo({ size = 'md', variant = 'blue', className = '' }: { size?: 'sm' | 'md' | 'lg'; variant?: 'blue' | 'light'; className?: string }) {
  const dims = {
    sm: 'h-9 w-9 rounded-xl',
    md: 'h-11 w-11 rounded-xl',
    lg: 'h-16 w-16 rounded-2xl',
  };
  if (variant === 'light') {
    return (
      <div className={`bg-white rounded-xl px-2 py-1 border border-slate-200/80 shrink-0 flex items-center justify-center overflow-hidden ${size === 'lg' ? 'h-14 w-44' : size === 'md' ? 'h-11 w-32' : 'h-9 w-28'} ${className}`}>
        <img
          src="/brand/rocketwheel-logo-light.jpg"
          alt="RocketWheel"
          className="h-full w-auto object-contain select-none"
          draggable={false}
        />
      </div>
    );
  }
  return (
    <div className={`${dims[size]} bg-[#2525D9] overflow-hidden shadow-sm shrink-0 flex items-center justify-center ring-1 ring-black/5 ${className}`}>
      <img
        src="/brand/rocketwheel-logo-blue.jpg"
        alt="RocketWheel"
        className="w-full h-full object-contain select-none"
        draggable={false}
      />
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toUpperCase();
  let cls = 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300';
  if (['APPROVED', 'DELIVERED', 'PAID', 'CAPTURED', 'PROCESSED', 'COMPLETED', 'RESOLVED'].includes(s)) {
    cls = 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800';
  } else if (['REJECTED', 'REJECTED_BY_VENDOR', 'CANCELLED', 'FAILED', 'SUSPENDED'].includes(s)) {
    cls = 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800';
  } else if (['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'AWAITING_CUSTOMER_APPROVAL', 'VENDOR_NOTIFIED', 'REVERIFICATION_REQUIRED', 'OFFERED'].includes(s)) {
    cls = 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800';
  } else if (['PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'ON_THE_WAY', 'DELIVERY_PARTNER_ASSIGNED', 'ACCEPTED_BY_VENDOR', 'CONFIRMED', 'PROCESSING'].includes(s)) {
    cls = 'bg-indigo-50 text-rwBlue ring-1 ring-indigo-200 dark:bg-rwBlue/30 dark:text-indigo-200 dark:ring-indigo-700';
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide ${cls}`}>
      {s.replace(/_/g, ' ')}
    </span>
  );
}

export function StatCard({
  label,
  value,
  sub,
  icon: Icon,
  accent = 'blue',
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  accent?: 'blue' | 'pink' | 'orange' | 'emerald';
}) {
  const colors = {
    blue: 'bg-indigo-50 text-[#2525D9] dark:bg-indigo-950/60 dark:text-indigo-300',
    pink: 'bg-rose-50 text-[#F00062] dark:bg-rose-950/60 dark:text-rose-300',
    orange: 'bg-orange-50 text-[#FF6B00] dark:bg-orange-950/60 dark:text-orange-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
  };
  return (
    <div className="bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex items-start justify-between gap-3 hover:border-slate-300 dark:hover:border-slate-700 transition">
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="mt-2 font-display text-2xl font-extrabold text-[#0F172A] dark:text-white truncate tabular-nums">{value}</p>
        {sub && <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{sub}</p>}
      </div>
      <div className={`p-2.5 rounded-xl shrink-0 ${colors[accent]}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon }: { title: string; description: string; icon: React.ElementType }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
      <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-rwBlue/20 text-rwBlue dark:text-indigo-300 flex items-center justify-center mb-3">
        <Icon className="w-7 h-7" />
      </div>
      <h3 className="font-display text-base font-bold text-slate-800 dark:text-slate-100">{title}</h3>
      <p className="text-sm text-slate-500 mt-1 max-w-sm">{description}</p>
    </div>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3 p-4">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-12 rounded-xl rw-skeleton" />
      ))}
    </div>
  );
}
