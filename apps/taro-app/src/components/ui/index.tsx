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
  primary: 'app-btn-primary',
  secondary: 'app-btn-secondary',
  ghost: 'app-btn-ghost',
  dark: 'app-btn-dark',
  gold: 'app-btn-gold',
  danger: 'app-btn-danger'
};

const BTN_SIZE: Record<ButtonSize, string> = {
  sm: 'h-[38px] leading-[36px] px-3.5 text-[13px] rounded-control',
  md: 'h-[44px] leading-[42px] px-4 text-[14px] rounded-control',
  lg: 'h-[48px] leading-[46px] px-5 text-[15px] rounded-2xl'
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
      className={`app-btn ${BTN_VARIANT[variant]} ${BTN_SIZE[size]} ${
        block ? 'w-full' : ''
      } ${disabled ? 'app-btn-disabled' : ''} ${className}`}
    >
      {children}
    </Button>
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
  'hero-dark': 'hero-jade-surface rounded-hero',
  elevated: 'card-elevated-surface rounded-card',
  tinted: 'bg-court-mint border border-brand-100 rounded-card'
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
    <View className={`flex items-center justify-between gap-2 px-0.5 ${className}`}>
      <View className='flex items-center gap-2 min-w-0'>
        <View className='w-1 h-4 rounded-full bg-brand-500 flex-shrink-0' />
        <Text className='block text-[15px] font-extrabold text-court-ink tracking-tight truncate'>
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
    tone === 'brand'
      ? 'bg-brand-50 border border-brand-100'
      : 'bg-court-soft border border-court-line/80';
  const labelCls = 'text-court-muted';
  const valCls = tone === 'brand' ? 'text-brand-700' : 'text-court-ink';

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
  const activeIdx = Math.max(
    0,
    options.findIndex((o) => o.key === value)
  );
  const count = Math.max(1, options.length);

  return (
    <View className='relative p-1 rounded-2xl bg-slate-200/65 border border-court-line/70 flex items-center'>
      <View
        className='seg-indicator absolute top-1 bottom-1 left-1 rounded-xl bg-white shadow-card border border-court-line/60 pointer-events-none'
        style={{
          width: `calc((100% - 8px) / ${count})`,
          transform: `translateX(${activeIdx * 100}%)`
        }}
      />
      {options.map((opt) => {
        const active = opt.key === value;
        return (
          <View
            key={opt.key}
            onClick={() => onChange(opt.key)}
            className='relative z-10 flex-1 h-[38px] rounded-xl flex items-center justify-center'
          >
            <Text
              className={`text-[13px] whitespace-nowrap transition-colors duration-150 ${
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

interface ToggleSwitchProps {
  checked: boolean;
  onChange: (next: boolean) => void;
}

export function ToggleSwitch({ checked, onChange }: ToggleSwitchProps) {
  return (
    <View
      onClick={() => onChange(!checked)}
      className={`w-[48px] h-[28px] rounded-full p-0.5 transition-colors duration-200 flex items-center flex-shrink-0 ${
        checked ? 'bg-brand-500' : 'bg-slate-300'
      }`}
    >
      <View
        className='w-[24px] h-[24px] rounded-full bg-white shadow-card transition-transform duration-200'
        style={{
          transform: checked ? 'translateX(20px)' : 'translateX(0px)'
        }}
      />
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
  badge = '随时开局',
  title,
  description,
  actionLabel,
  onAction
}: EmptyStateProps) {
  return (
    <SurfaceCard variant='hero' className='p-6 text-center reveal reveal-1'>
      <View className='w-12 h-12 mx-auto rounded-2xl bg-brand-50 border border-brand-200/80 flex items-center justify-center shadow-card'>
        <Text className='text-[20px] text-brand-600 font-black'>羽</Text>
      </View>
      <Text className='inline-block mt-3 px-2.5 py-0.5 rounded-full bg-brand-50 text-[11px] font-bold text-brand-700 border border-brand-100'>
        {badge}
      </Text>
      <Text className='block mt-2 text-[18px] font-extrabold text-court-ink'>{title}</Text>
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
    <View className='fixed left-0 right-0 bottom-0 z-20 bg-white/95 backdrop-blur-md border-t border-court-line shadow-sticky px-4 pt-2.5 safe-bottom-bar'>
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
      ? 'bg-accent-blueSoft text-accent-blue border-blue-200'
      : 'bg-brand-50 text-brand-700 border-brand-100';
  const sizeCls = size === 'md' ? 'w-10 h-10 text-[15px]' : 'w-7 h-7 text-[12px]';

  return (
    <View
      className={`rounded-full border flex items-center justify-center font-extrabold flex-shrink-0 ${ringCls} ${sizeCls}`}
    >
      <Text>{initial}</Text>
    </View>
  );
}
