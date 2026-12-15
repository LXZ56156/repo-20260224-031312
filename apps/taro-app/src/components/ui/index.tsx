import type { ReactNode } from 'react';
import { View, Text, Button } from '@tarojs/components';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'dark' | 'gold' | 'danger';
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
  primary: 'bg-brand-600 text-white shadow-card active:bg-brand-700',
  secondary: 'bg-brand-50 text-brand-700 border border-brand-100 active:bg-brand-100',
  ghost: 'bg-white text-court-ink border border-court-line active:bg-court-soft',
  dark: 'bg-court-ink text-white active:opacity-85',
  gold: 'bg-accent-amber text-court-ink font-extrabold shadow-card active:opacity-90',
  danger: 'bg-rose-50 text-accent-rose border border-rose-200 active:bg-rose-100'
};

const BTN_SIZE: Record<ButtonSize, string> = {
  sm: 'h-[38px] leading-[38px] px-3.5 text-[13px] rounded-control',
  md: 'h-[44px] leading-[44px] px-4 text-[14px] rounded-control',
  lg: 'h-[48px] leading-[48px] px-5 text-[15px] rounded-2xl'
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
    <Button
      data-primary-cta={primaryCta ? 'true' : undefined}
      disabled={disabled}
      onClick={disabled ? undefined : onClick}
      className={`m-0 font-bold whitespace-nowrap transition-transform active:scale-[0.98] ${
        BTN_VARIANT[variant]
      } ${BTN_SIZE[size]} ${block ? 'w-full' : ''} ${disabled ? 'opacity-50' : ''} ${className}`}
    >
      {children}
    </Button>
  );
}

export type CardVariant = 'default' | 'hero-dark' | 'elevated' | 'tinted';

interface SurfaceCardProps {
  children: ReactNode;
  variant?: CardVariant;
  className?: string;
  onClick?: () => void;
}

const CARD_VARIANT: Record<CardVariant, string> = {
  default: 'bg-court-surface border border-court-line shadow-card rounded-card',
  elevated: 'bg-court-surface border border-brand-100 shadow-elevated rounded-hero',
  tinted: 'bg-brand-50/75 border border-brand-100 rounded-card',
  'hero-dark': 'court-hero-bg text-white border border-brand-700/60 shadow-elevated rounded-hero'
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
      className={`${CARD_VARIANT[variant]} ${onClick ? 'active:opacity-90' : ''} ${className}`}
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

export function SectionHeader({ title, kicker, right, className = '' }: SectionHeaderProps) {
  return (
    <View className={`flex items-end justify-between gap-2 px-1 ${className}`}>
      <View className='min-w-0'>
        {kicker && (
          <Text className='block text-[10px] font-bold tracking-[0.14em] text-brand-700 uppercase'>
            {kicker}
          </Text>
        )}
        <Text className='block text-[15px] font-extrabold text-court-ink tracking-tight'>
          {title}
        </Text>
      </View>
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
    tone === 'dark'
      ? 'bg-white/10 border border-white/15'
      : tone === 'brand'
      ? 'bg-brand-50 border border-brand-100'
      : 'bg-court-soft border border-court-line';
  const labelCls = tone === 'dark' ? 'text-brand-100' : 'text-court-muted';
  const valCls =
    tone === 'dark' ? 'text-white' : tone === 'brand' ? 'text-brand-700' : 'text-court-ink';

  return (
    <View className={`rounded-control px-3 py-2.5 ${wrapCls}`}>
      <Text className={`block text-[11px] font-semibold ${labelCls}`}>{label}</Text>
      <Text className={`block mt-0.5 text-[18px] font-black tabular-nums leading-tight ${valCls}`}>
        {value}
      </Text>
      {sub && <Text className={`block mt-0.5 text-[10px] ${labelCls}`}>{sub}</Text>}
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
}

export function SegmentTabs<T extends string>({
  options,
  value,
  onChange
}: SegmentTabsProps<T>) {
  return (
    <View className='p-1 rounded-2xl bg-court-soft border border-court-line flex items-center gap-1'>
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <View
            key={opt.key}
            onClick={() => onChange(opt.key)}
            className={`flex-1 h-[38px] rounded-xl flex items-center justify-center transition-all ${
              active ? 'bg-court-surface shadow-card border border-court-line/70' : ''
            }`}
          >
            <Text
              className={`text-[13px] whitespace-nowrap ${
                active ? 'font-extrabold text-brand-700' : 'font-semibold text-court-muted'
              }`}
            >
              {opt.label}
            </Text>
          </View>
        );
      })}
    </View>
  );
}

interface EmptyStateProps {
  badge?: string;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  badge = 'COURT READY',
  title,
  description,
  actionLabel,
  onAction
}: EmptyStateProps) {
  return (
    <SurfaceCard variant='elevated' className='p-6 text-center'>
      <View className='w-12 h-12 mx-auto rounded-2xl court-hero-bg flex items-center justify-center shadow-card'>
        <Text className='text-[20px] text-white font-black'>羽</Text>
      </View>
      <Text className='block mt-3 text-[10px] font-bold tracking-[0.16em] text-brand-700 uppercase'>
        {badge}
      </Text>
      <Text className='block mt-1.5 text-[18px] font-extrabold text-court-ink'>{title}</Text>
      <Text className='block mt-2 text-[13px] text-court-muted leading-relaxed'>{description}</Text>
      {actionLabel && onAction && (
        <View className='mt-5'>
          <AppButton block size='lg' primaryCta onClick={onAction}>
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
    <View className='fixed left-0 right-0 bottom-0 z-20 bg-court-surface/95 backdrop-blur-md border-t border-court-line shadow-sticky px-4 pt-2.5 safe-bottom-bar'>
      {children}
    </View>
  );
}

interface PlayerAvatarProps {
  name: string;
  gender?: 'male' | 'female' | 'unknown';
  size?: 'sm' | 'md';
}

export function PlayerAvatar({ name, gender = 'unknown', size = 'sm' }: PlayerAvatarProps) {
  const initial = (name || '球').trim().slice(0, 1);
  const ringCls =
    gender === 'female'
      ? 'bg-rose-50 text-accent-rose border-rose-200'
      : gender === 'male'
      ? 'bg-blue-50 text-accent-blue border-blue-200'
      : 'bg-brand-50 text-brand-700 border-brand-100';
  const sizeCls = size === 'md' ? 'w-9 h-9 text-[14px]' : 'w-7 h-7 text-[12px]';

  return (
    <View
      className={`${sizeCls} rounded-full border font-extrabold flex items-center justify-center flex-shrink-0 ${ringCls}`}
    >
      <Text>{initial}</Text>
    </View>
  );
}
