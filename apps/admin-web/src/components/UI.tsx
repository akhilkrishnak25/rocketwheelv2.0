import React from 'react';

export function BrandLogo({ size = 'md', className = '' }: { size?: 'sm' | 'md' | 'lg'; className?: string }) {
  const heights = { sm: 'h-8', md: 'h-11', lg: 'h-16' };
  return (
    <div className={`inline-flex items-center justify-center rounded-xl bg-white px-2.5 py-1 shadow-sm border border-slate-100 ${className}`}>
      <img
        src="/brand/rocketwheel-logo.jpg"
        alt="RocketWheel"
        className={`${heights[size]} w-auto object-contain select-none`}
        draggable={false}
      />
    </div>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const s = (status || '').toUpperCase();
  let cls = 'bg-slate-100 text-slate-700';
  if (['APPROVED', 'DELIVERED', 'PAID', 'CAPTURED', 'PROCESSED', 'COMPLETED', 'RESOLVED'].includes(s)) {
    cls = 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200';
  } else if (['REJECTED', 'REJECTED_BY_VENDOR', 'CANCELLED', 'FAILED', 'SUSPENDED'].includes(s)) {
    cls = 'bg-rose-50 text-rose-700 ring-1 ring-rose-200';
  } else if (['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'AWAITING_CUSTOMER_APPROVAL', 'VENDOR_NOTIFIED', 'REVERIFICATION_REQUIRED', 'OFFERED'].includes(s)) {
    cls = 'bg-amber-50 text-amber-800 ring-1 ring-amber-200';
  } else if (['PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'ON_THE_WAY', 'DELIVERY_PARTNER_ASSIGNED', 'ACCEPTED_BY_VENDOR', 'CONFIRMED', 'PROCESSING'].includes(s)) {
    cls = 'bg-indigo-50 text-rwBlue ring-1 ring-indigo-200';
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cls}`}>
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
    blue: 'bg-blue-50 text-rwBlue',
    pink: 'bg-pink-50 text-rwPink',
    orange: 'bg-orange-50 text-amber-600',
    emerald: 'bg-emerald-50 text-emerald-600',
  };
  return (
    <div className="rw-card p-5 flex items-start justify-between gap-3">
      <div className="min-w-0">
        <p className="text-xs font-medium text-slate-500 uppercase tracking-wider">{label}</p>
        <p className="mt-1.5 text-2xl font-bold text-slate-900 dark:text-white truncate">{value}</p>
        {sub && <p className="mt-1 text-xs text-slate-500">{sub}</p>}
      </div>
      <div className={`p-3 rounded-xl shrink-0 ${colors[accent]}`}>
        <Icon className="w-5 h-5" />
      </div>
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon }: { title: string; description: string; icon: React.ElementType }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
      <div className="w-14 h-14 rounded-2xl bg-indigo-50 text-rwBlue flex items-center justify-center mb-3">
        <Icon className="w-7 h-7" />
      </div>
      <h3 className="text-base font-semibold text-slate-800 dark:text-slate-100">{title}</h3>
      <p className="text-sm text-slate-500 mt-1 max-w-sm">{description}</p>
    </div>
  );
}

export function SkeletonRows({ count = 5 }: { count?: number }) {
  return (
    <div className="space-y-3 p-4 animate-pulse">
      {Array.from({ length: count }).map((_, i) => (
        <div key={i} className="h-12 rounded-xl bg-slate-100 dark:bg-slate-800" />
      ))}
    </div>
  );
}
