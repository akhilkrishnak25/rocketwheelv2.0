import React, { useRef, useState } from 'react';
import { X, UploadCloud, Trash2, AlertTriangle, RefreshCw } from 'lucide-react';
import { resolveAsset, api } from '../lib/api';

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
  if (['APPROVED', 'ACTIVE', 'DELIVERED', 'PAID', 'CAPTURED', 'PROCESSED', 'COMPLETED', 'RESOLVED'].includes(s)) {
    cls = 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:ring-emerald-800';
  } else if (['REJECTED', 'REJECTED_BY_VENDOR', 'CANCELLED', 'FAILED', 'SUSPENDED', 'INACTIVE'].includes(s)) {
    cls = 'bg-rose-50 text-rose-700 ring-1 ring-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:ring-rose-800';
  } else if (['PENDING', 'SUBMITTED', 'UNDER_REVIEW', 'AWAITING_CUSTOMER_APPROVAL', 'VENDOR_NOTIFIED', 'REVERIFICATION_REQUIRED', 'OFFERED'].includes(s)) {
    cls = 'bg-amber-50 text-amber-800 ring-1 ring-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:ring-amber-800';
  } else if (['PREPARING', 'READY_FOR_PICKUP', 'PICKED_UP', 'ON_THE_WAY', 'DELIVERY_PARTNER_ASSIGNED', 'ACCEPTED_BY_VENDOR', 'CONFIRMED', 'PROCESSING'].includes(s)) {
    cls = 'bg-indigo-50 text-[#2525D9] ring-1 ring-indigo-200 dark:bg-indigo-950/60 dark:text-indigo-200 dark:ring-indigo-700';
  }
  return (
    <span className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[10px] font-extrabold tracking-wide whitespace-nowrap ${cls}`}>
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
  onClick,
}: {
  label: string;
  value: string | number;
  sub?: string;
  icon: React.ElementType;
  accent?: 'blue' | 'pink' | 'orange' | 'emerald';
  onClick?: () => void;
}) {
  const colors = {
    blue: 'bg-indigo-50 text-[#2525D9] dark:bg-indigo-950/60 dark:text-indigo-300',
    pink: 'bg-rose-50 text-[#F00062] dark:bg-rose-950/60 dark:text-rose-300',
    orange: 'bg-orange-50 text-[#FF6B00] dark:bg-orange-950/60 dark:text-orange-300',
    emerald: 'bg-emerald-50 text-emerald-600 dark:bg-emerald-950/60 dark:text-emerald-300',
  };
  const Tag = onClick ? 'button' : 'div';
  return (
    <Tag
      type={onClick ? 'button' : undefined}
      onClick={onClick}
      className={`w-full text-left bg-white dark:bg-slate-900 rounded-2xl border border-slate-200/80 dark:border-slate-800 p-5 flex items-start justify-between gap-3 transition ${onClick ? 'hover:border-[#2525D9]/40 hover:shadow-sm cursor-pointer' : ''}`}
    >
      <div className="min-w-0">
        <p className="text-[11px] font-bold text-slate-500 dark:text-slate-400 uppercase tracking-wider">{label}</p>
        <p className="mt-2 font-display text-2xl font-extrabold text-[#0F172A] dark:text-white truncate tabular-nums">{value}</p>
        {sub && <p className="mt-1 text-xs font-medium text-slate-500 dark:text-slate-400">{sub}</p>}
      </div>
      <div className={`p-2.5 rounded-xl shrink-0 ${colors[accent]}`}>
        <Icon className="w-5 h-5" />
      </div>
    </Tag>
  );
}

export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3 pb-1">
      <div>
        <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#0F172A] dark:text-white tracking-tight">{title}</h2>
        {subtitle && <p className="text-xs sm:text-sm text-slate-500 mt-0.5">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function EmptyState({ title, description, icon: Icon }: { title: string; description: string; icon: React.ElementType }) {
  return (
    <div className="flex flex-col items-center justify-center py-14 px-4 text-center">
      <div className="w-14 h-14 rounded-2xl bg-indigo-50 dark:bg-indigo-950/60 text-[#2525D9] dark:text-indigo-300 flex items-center justify-center mb-3">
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

export function SideDrawer({
  open,
  title,
  subtitle,
  width = 'max-w-2xl',
  onClose,
  children,
}: {
  open: boolean;
  title: string;
  subtitle?: string;
  width?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <div className="fixed inset-0 bg-slate-950/45 backdrop-blur-[2px]" onClick={onClose} />
      <aside className={`relative z-10 w-full ${width} h-full bg-white dark:bg-slate-900 shadow-2xl border-l border-slate-200 dark:border-slate-800 flex flex-col`}>
        <header className="px-6 py-4 border-b border-slate-200/80 dark:border-slate-800 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h3 className="font-display text-lg font-extrabold text-[#0F172A] dark:text-white truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 truncate">{subtitle}</p>}
          </div>
          <button
            onClick={onClose}
            aria-label="Close panel"
            className="p-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </header>
        <div className="flex-1 overflow-y-auto p-6">{children}</div>
      </aside>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  tone = 'primary',
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  tone?: 'primary' | 'danger';
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
      <div className="fixed inset-0 bg-slate-950/50 backdrop-blur-[2px]" onClick={onCancel} />
      <div className="relative z-10 w-full max-w-md bg-white dark:bg-slate-900 rounded-2xl border border-slate-200 dark:border-slate-800 shadow-2xl p-6 space-y-4">
        <div className="flex items-start gap-3">
          <div className={`p-2.5 rounded-xl shrink-0 ${tone === 'danger' ? 'bg-rose-50 text-[#F00062]' : 'bg-indigo-50 text-[#2525D9]'}`}>
            <AlertTriangle className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display text-base font-extrabold text-[#0F172A] dark:text-white">{title}</h3>
            <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed">{message}</p>
          </div>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onCancel} className="rw-btn-ghost py-2 px-4 text-xs">Cancel</button>
          <button
            type="button"
            disabled={loading}
            onClick={onConfirm}
            className={`py-2 px-4 rounded-xl text-xs font-extrabold text-white transition disabled:opacity-50 ${tone === 'danger' ? 'bg-[#F00062] hover:brightness-110' : 'bg-[#2525D9] hover:brightness-110'}`}
          >
            {loading ? 'Processing…' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * Direct Device Image Uploader (Drag-and-Drop + File Picker + Preview + Replace + Remove)
 * NO URL text input — strictly direct device upload to existing backend storage.
 */
export function ImageUploader({
  value,
  onChange,
  uploadEndpoint = '/categories/upload-image',
  label = 'Upload Image',
  compact = false,
}: {
  value: string | null;
  onChange: (url: string | null) => void;
  uploadEndpoint?: string;
  label?: string;
  compact?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');

  async function handleFile(file?: File | null) {
    if (!file) return;
    setError('');
    const allowed = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setError('Only JPG, JPEG, PNG, and WEBP images are allowed.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Image must be 5 MB or smaller.');
      return;
    }
    setUploading(true);
    try {
      const fd = new FormData();
      fd.append('image', file);
      const res = await api(uploadEndpoint, { method: 'POST', body: fd });
      onChange(res.url);
    } catch (err: any) {
      setError(err.message || 'Upload failed.');
    } finally {
      setUploading(false);
    }
  }

  return (
    <div className="space-y-1.5">
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/jpg,image/png,image/webp"
        className="hidden"
        onChange={(e) => handleFile(e.target.files?.[0])}
      />
      {value ? (
        <div className={`relative rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 overflow-hidden flex items-center gap-3 ${compact ? 'p-2' : 'p-3'}`}>
          <img
            src={resolveAsset(value)}
            alt="Preview"
            className={`${compact ? 'w-12 h-12' : 'w-16 h-16'} rounded-lg object-cover bg-white shrink-0 border border-slate-200/70`}
          />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-bold text-[#0F172A] dark:text-white truncate">Image uploaded</p>
            <div className="flex gap-2 mt-1.5">
              <button
                type="button"
                onClick={() => inputRef.current?.click()}
                disabled={uploading}
                className="text-[11px] font-bold text-[#2525D9] dark:text-indigo-400 inline-flex items-center gap-1 hover:underline"
              >
                <RefreshCw className={`w-3 h-3 ${uploading ? 'animate-spin' : ''}`} /> Replace
              </button>
              <button
                type="button"
                onClick={() => onChange(null)}
                className="text-[11px] font-bold text-[#F00062] inline-flex items-center gap-1 hover:underline"
              >
                <Trash2 className="w-3 h-3" /> Remove
              </button>
            </div>
          </div>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(e) => { e.preventDefault(); setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => { e.preventDefault(); setDragging(false); handleFile(e.dataTransfer.files?.[0]); }}
          disabled={uploading}
          className={`w-full rounded-xl border-2 border-dashed transition flex flex-col items-center justify-center gap-1 text-center ${compact ? 'py-3 px-3' : 'py-5 px-4'} ${
            dragging
              ? 'border-[#2525D9] bg-indigo-50/70 dark:bg-indigo-950/30'
              : 'border-slate-300 dark:border-slate-700 bg-slate-50/60 dark:bg-slate-800/40 hover:border-[#2525D9]'
          }`}
        >
          <UploadCloud className={`w-5 h-5 ${uploading ? 'animate-bounce text-[#2525D9]' : 'text-slate-400'}`} />
          <span className="text-xs font-bold text-slate-700 dark:text-slate-200">
            {uploading ? 'Uploading…' : label}
          </span>
          <span className="text-[10px] text-slate-400">Drag &amp; drop or click (JPG, PNG, WEBP · max 5 MB)</span>
        </button>
      )}
      {error && <p className="text-[11px] font-semibold text-[#F00062]">{error}</p>}
    </div>
  );
}
