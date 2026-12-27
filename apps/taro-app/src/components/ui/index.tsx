import type { ReactNode } from 'react';
import { Image, Text, View } from '@tarojs/components';
import { Trophy } from 'lucide-react-taro';

export type ButtonVariant =
  | 'primary'
  | 'light'
  | 'glass-dark'
  | 'emerald'
  | 'secondary'
  | 'muted'
  | 'ghost'
  | 'dark'
  | 'gold'
  | 'danger';
export type ButtonSize = 'sm' | 'md' | 'lg';

interface AppButtonProps {
  children: ReactNode;
  onClick?: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  block?: boolean;
  disabled?: boolean;
  primaryCta?: boolean;
  className?: string;
}

const BTN_VARIANT: Record<ButtonVariant, string> = {
  primary: 'app-btn-primary',
  light: 'app-btn-light',
  'glass-dark': 'app-btn-glass-dark',
  emerald: 'app-btn-emerald',
  secondary: 'app-btn-secondary',
  muted: 'app-btn-muted',
  ghost: 'app-btn-ghost',
  dark: 'app-btn-secondary',
  gold: 'app-btn-gold',
  danger: 'app-btn-danger'
};

const BTN_SIZE: Record<ButtonSize, string> = {
  sm: 'h-[36px] px-4 text-[13px] rounded-full',
  md: 'h-[46px] px-5 text-[15px] rounded-full',
  lg: 'h-[52px] px-6 text-[16px] rounded-full'
};

export function AppButton({
  children,
  onClick,
  variant = 'primary',
  size = 'md',
  block = false,
  disabled = false,
  primaryCta = false,
  className = ''
}: AppButtonProps) {
  return (
    <View
      data-primary-cta={primaryCta ? 'true' : undefined}
      onClick={disabled ? undefined : onClick}
      className={`app-btn ${BTN_VARIANT[variant]} ${BTN_SIZE[size]} ${
        block ? 'app-btn-block' : ''
      } ${disabled ? 'app-btn-disabled' : ''} ${className}`}
    >
      <Text className='leading-none truncate'>{children}</Text>
    </View>
  );
}

export type CardVariant = 'default' | 'hero' | 'hero-dark' | 'elevated' | 'tinted';

interface SurfaceCardProps {
  children: ReactNode;
  variant?: CardVariant;
  className?: string;
  onClick?: () => void;
}

const CARD_VARIANT: Record<CardVariant, string> = {
  default: 'card-jade-surface rounded-card',
  hero: 'hero-jade-surface rounded-hero',
  'hero-dark': 'hero-obsidian-surface rounded-hero',
  elevated: 'card-elevated-surface rounded-card',
  tinted: 'bg-white shadow-card rounded-card'
};

export function SurfaceCard({
  children,
  variant = 'default',
  className = '',
  onClick
}: SurfaceCardProps) {
  return (
    <View
      onClick={onClick}
      className={`${CARD_VARIANT[variant]} ${onClick ? 'tap-card' : ''} ${className}`}
    >
      {children}
    </View>
  );
}

interface SectionHeaderProps {
  title: string;
  kicker?: string;
  right?: ReactNode;
  className?: string;
}

export function SectionHeader({ title, right, className = '' }: SectionHeaderProps) {
  return (
    <View className={`flex items-center justify-between gap-2 px-1 ${className}`}>
      <Text className='block text-[15px] font-bold text-court-ink tracking-tight truncate'>
        {title}
      </Text>
      {right ? <View className='flex-shrink-0'>{right}</View> : null}
    </View>
  );
}

interface MetricTileProps {
  label: string;
  value: string | number;
  sub?: string;
  tone?: 'default' | 'brand' | 'dark';
}

export function MetricTile({ label, value, sub, tone = 'default' }: MetricTileProps) {
  const wrapCls =
    tone === 'brand'
      ? 'bg-brand-50'
      : 'bg-court-soft';
  const valCls = tone === 'brand' ? 'text-brand-600' : 'text-court-ink';

  return (
    <View className={`rounded-control px-3 py-2.5 ${wrapCls}`}>
      <Text className='block text-[11px] font-medium text-court-muted'>{label}</Text>
      <Text className={`block mt-0.5 text-[18px] font-bold tabular-nums leading-tight ${valCls}`}>
        {value}
      </Text>
      {sub && <Text className='block mt-0.5 text-[10px] text-court-muted'>{sub}</Text>}
    </View>
  );
}

interface SegmentOption<T extends string> {
  key: T;
  label: string;
}

interface SegmentTabsProps<T extends string> {
  options: Array<SegmentOption<T>>;
  value: T;
  onChange: (val: T) => void;
  size?: 'sm' | 'md';
  className?: string;
}

export function SegmentTabs<T extends string>({
  options,
  value,
  onChange,
  size = 'md',
  className = ''
}: SegmentTabsProps<T>) {
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const count = Math.max(1, options.length);
  const heightCls = size === 'sm' ? 'h-[28px]' : 'h-[32px]';
  const textCls = size === 'sm' ? 'text-[12px]' : 'text-[13px]';

  return (
    <View
      className={`p-[3px] rounded-full bg-black/[0.045] ${className}`}
    >
      <View className='relative flex items-center'>
        <View
          className='seg-indicator absolute top-0 bottom-0 left-0 rounded-full bg-white pointer-events-none'
          style={{
            width: `${100 / count}%`,
            transform: `translateX(${activeIdx * 100}%)`
          }}
        />
        {options.map((opt) => {
          const active = opt.key === value;
          return (
            <View
              key={opt.key}
              onClick={() => onChange(opt.key)}
              className={`relative z-10 flex-1 ${heightCls} rounded-full flex items-center justify-center`}
            >
              <Text
                className={`${textCls} tabular-nums whitespace-nowrap transition-colors duration-150 ${
                  active ? 'font-semibold text-court-ink' : 'font-medium text-court-muted'
                }`}
              >
                {opt.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function ToggleSwitch({ checked, onChange }: ToggleSwitchProps) {
  return (
    <View
      onClick={() => onChange(!checked)}
      className={`toggle-track ${checked ? 'bg-brand-500' : 'bg-black/[0.14]'}`}
    >
      <View className={`toggle-thumb ${checked ? 'toggle-thumb-on' : ''}`} />
    </View>
  );
}

interface EmptyStateProps {
  badge?: string;
  title: string;
  description?: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction
}: EmptyStateProps) {
  return (
    <SurfaceCard variant='hero-dark' className='px-6 py-9 text-center'>
      <View className='w-14 h-14 mx-auto rounded-[18px] bg-brand-50 border border-brand-200/70 flex items-center justify-center'>
        <Trophy size={26} color='#059669' strokeWidth={1.75} />
      </View>
      <Text className='block mt-4 text-[20px] font-bold text-court-ink tracking-tight'>{title}</Text>
      {description && (
        <Text className='block mt-1.5 text-[13px] text-court-muted leading-relaxed'>{description}</Text>
      )}
      {actionLabel && onAction && (
        <View className='mt-6'>
          <AppButton variant='primary' block size='lg' primaryCta onClick={onAction}>
            {actionLabel}
          </AppButton>
        </View>
      )}
    </SurfaceCard>
  );
}

interface StickyActionBarProps {
  children: ReactNode;
}

export function StickyActionBar({ children }: StickyActionBarProps) {
  return (
    <View className='fixed left-0 right-0 bottom-0 z-20 px-3 pt-2 safe-bottom-bar sticky-bottom-fade'>
      <View className='rounded-[28px] ios-glass-bottom px-3.5 py-2.5'>
        {children}
      </View>
    </View>
  );
}

interface SkeletonCardProps {
  variant?: 'hero' | 'list';
}

export function SkeletonCard({ variant = 'list' }: SkeletonCardProps) {
  if (variant === 'hero') {
    return (
      <SurfaceCard variant='hero' className='p-5 flex flex-col gap-4'>
        <View className='flex items-center justify-between'>
          <View className='h-3.5 w-24 rounded-full skeleton-shimmer' />
          <View className='h-5 w-14 rounded-full skeleton-shimmer' />
        </View>
        <View className='flex flex-col gap-2'>
          <View className='h-6 w-3/4 rounded-lg skeleton-shimmer' />
          <View className='h-3.5 w-1/2 rounded-full skeleton-shimmer' />
        </View>
        <View className='h-2 w-full rounded-full skeleton-shimmer' />
        <View className='flex items-center gap-2.5 pt-1'>
          <View className='h-[45px] flex-1 rounded-full skeleton-shimmer' />
          <View className='h-[45px] w-[104px] rounded-full skeleton-shimmer' />
        </View>
      </SurfaceCard>
    );
  }
  return (
    <SurfaceCard className='p-4 flex flex-col gap-3'>
      <View className='h-4 w-2/3 rounded-md skeleton-shimmer' />
      <View className='h-3 w-1/2 rounded-full skeleton-shimmer' />
    </SurfaceCard>
  );
}

interface PlayerAvatarProps {
  name: string;
  gender?: 'male' | 'female' | 'unknown';
  size?: 'xs' | 'sm' | 'md';
  avatarUrl?: string;
}

export function PlayerAvatar({
  name,
  gender = 'unknown',
  size = 'sm',
  avatarUrl
}: PlayerAvatarProps) {
  const initial = (name || '球').trim().slice(0, 1);
  const cleanAvatarUrl = String(avatarUrl || '').trim();
  const hasHttpAvatar = /^https?:\/\//i.test(cleanAvatarUrl);
  const ringCls =
    gender === 'female'
      ? 'bg-rose-50 text-accent-rose'
      : gender === 'male'
      ? 'bg-accent-blueSoft text-accent-blue'
      : 'bg-brand-50 text-brand-600';
  const sizeCls =
    size === 'md'
      ? 'w-11 h-11 text-[16px]'
      : size === 'xs'
      ? 'w-7 h-7 text-[12px]'
      : 'w-8 h-8 text-[13px]';

  return (
    <View
      className={`rounded-full overflow-hidden flex items-center justify-center font-bold flex-shrink-0 ${ringCls} ${sizeCls}`}
    >
      {hasHttpAvatar ? (
        <Image
          src={cleanAvatarUrl}
          mode='aspectFill'
          className='w-full h-full rounded-full'
        />
      ) : (
        <Text>{initial}</Text>
      )}
    </View>
  );
}
