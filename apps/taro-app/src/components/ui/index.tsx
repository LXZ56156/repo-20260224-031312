import { useEffect, useState, type ReactNode } from 'react';
import { Image, Text, View } from '@tarojs/components';
import { Trophy, X } from 'lucide-react-taro';
import { COLORS } from '../../theme/tokens';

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
  loading?: boolean;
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
  sm: 'h-[40px] px-4 text-[13px] rounded-full',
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
  loading = false,
  primaryCta = false,
  className = ''
}: AppButtonProps) {
  const isBlocked = disabled || loading;
  return (
    <View
      data-primary-cta={primaryCta ? 'true' : undefined}
      onClick={isBlocked ? undefined : onClick}
      className={`app-btn gap-2 ${BTN_VARIANT[variant]} ${BTN_SIZE[size]} ${
        block ? 'app-btn-block' : ''
      } ${isBlocked ? 'app-btn-disabled' : ''} ${className}`}
    >
      {loading && (
        <View className='w-3.5 h-3.5 rounded-full border-2 border-current border-t-transparent spin-icon flex-shrink-0' />
      )}
      <Text className='leading-none truncate tabular-nums min-w-0 max-w-full'>{children}</Text>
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
  tinted: 'bg-brand-50/75 border border-brand-200/50 rounded-card'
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
    <View className={`flex items-center justify-between gap-2 px-4 ${className}`}>
      <Text className='block text-[15px] font-bold text-court-ink tracking-tight truncate'>
        {title}
      </Text>
      {right ? <View className='flex-shrink-0'>{right}</View> : null}
    </View>
  );
}

export type PillTagTone = 'default' | 'brand' | 'blue' | 'rose' | 'amber' | 'muted';
export type PillTagSize = 'sm' | 'md';

export interface PillTagProps {
  active?: boolean;
  tone?: PillTagTone;
  size?: PillTagSize;
  onClick?: () => void;
  className?: string;
  children: ReactNode;
}

const PILL_ACTIVE_TONE: Record<PillTagTone, string> = {
  default: 'bg-brand-500 text-white shadow-card',
  brand: 'bg-brand-500 text-white shadow-card',
  blue: 'bg-accent-blue text-white shadow-card',
  rose: 'bg-accent-rose text-white shadow-card',
  amber: 'bg-accent-amber text-white shadow-card',
  muted: 'bg-brand-50 text-brand-700 border border-brand-200/80 shadow-card'
};

const PILL_IDLE_TONE: Record<PillTagTone, string> = {
  default: 'ios-glass-pill text-court-body',
  brand: 'bg-brand-50 text-brand-700 border border-brand-200/70',
  blue: 'bg-accent-blueSoft text-accent-blue border border-blue-200/70',
  rose: 'bg-rose-50 text-accent-rose border border-rose-200/70',
  amber: 'bg-amber-50 text-accent-gold border border-amber-200/70',
  muted: 'bg-court-soft text-court-muted'
};

const PILL_SIZE: Record<PillTagSize, string> = {
  sm: 'h-[28px] px-3 text-[12px]',
  md: 'h-[34px] px-3.5 text-[13px]'
};

export function PillTag({
  active = false,
  tone = 'default',
  size = 'sm',
  onClick,
  className = '',
  children
}: PillTagProps) {
  const toneCls = active ? PILL_ACTIVE_TONE[tone] : PILL_IDLE_TONE[tone];
  const isPrimitive = typeof children === 'string' || typeof children === 'number';

  return (
    <View
      onClick={onClick}
      className={`inline-flex items-center justify-center gap-1 rounded-full font-semibold flex-shrink-0 ${
        PILL_SIZE[size]
      } ${toneCls} ${onClick ? 'tap-pill' : ''} ${className}`}
    >
      {isPrimitive ? (
        <Text className='leading-none whitespace-nowrap tabular-nums'>{children}</Text>
      ) : (
        children
      )}
    </View>
  );
}

export interface ModalSheetProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  subtitle?: string;
  showClose?: boolean;
  maxWidthClass?: string;
  position?: 'center' | 'top';
  /** C3 安全淡入（默认，适用于含原生输入弹窗）；C1 底部景深抽屉（适用于无输入预览/筛选） */
  variant?: 'fade' | 'sheet';
  bodyClassName?: string;
  children: ReactNode;
}

let h5BodyLockCount = 0;
let h5PreviousBodyOverflow = '';
let h5DepthModalCount = 0;

function acquireH5BodyScrollLock(): () => void {
  if (process.env.TARO_ENV !== 'h5' || typeof document === 'undefined' || !document.body) {
    return () => {};
  }
  if (h5BodyLockCount === 0) {
    h5PreviousBodyOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
  }
  h5BodyLockCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    h5BodyLockCount = Math.max(0, h5BodyLockCount - 1);
    if (h5BodyLockCount === 0 && typeof document !== 'undefined' && document.body) {
      document.body.style.overflow = h5PreviousBodyOverflow;
    }
  };
}

function acquireH5DepthScale(): () => void {
  if (process.env.TARO_ENV !== 'h5' || typeof document === 'undefined' || !document.documentElement) {
    return () => {};
  }
  if (h5DepthModalCount === 0) {
    document.documentElement.classList.add('depth-modal-open');
  }
  h5DepthModalCount += 1;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    h5DepthModalCount = Math.max(0, h5DepthModalCount - 1);
    if (h5DepthModalCount === 0 && typeof document !== 'undefined' && document.documentElement) {
      document.documentElement.classList.remove('depth-modal-open');
    }
  };
}

export function ModalSheet({
  open,
  onClose,
  title,
  subtitle,
  showClose = true,
  maxWidthClass = 'max-w-[350px]',
  position = 'center',
  variant = 'fade',
  bodyClassName = '',
  children
}: ModalSheetProps) {
  const isSheet = variant === 'sheet';

  useEffect(() => {
    if (!open) return;
    const releaseLock = acquireH5BodyScrollLock();
    const releaseDepth = isSheet ? acquireH5DepthScale() : () => {};
    return () => {
      releaseDepth();
      releaseLock();
    };
  }, [open, isSheet]);

  if (!open) return null;

  const isTopPosition = position === 'top' && !isSheet;

  return (
    <View className='fixed inset-0 z-[100]'>
      {/* 独立遮罩防穿透层：与弹窗卡片为兄弟节点，避免外层 catchMove 吞掉 WeApp 内部 ScrollView 手势 */}
      <View
        catchMove
        onClick={onClose}
        className={`fixed inset-0 ${
          isSheet
            ? 'bg-black/[0.36] backdrop-blur-[10px]'
            : 'bg-black/[0.32] backdrop-blur-[8px]'
        }`}
      />
      <View
        className={`relative z-10 w-full h-full flex justify-center pointer-events-none ${
          isSheet
            ? 'items-end px-0'
            : isTopPosition
            ? 'items-start pt-[84px] px-5'
            : 'items-center px-5'
        }`}
      >
        <View
          onClick={(e) => e.stopPropagation()}
          className={`pointer-events-auto w-full ${
            isSheet
              ? `${maxWidthClass} max-h-[86vh] bg-white rounded-t-[28px] shadow-elevated px-5 pt-3 safe-bottom-bar drawer-sheet-ios`
              : `${maxWidthClass} ${
                  isTopPosition ? 'max-h-[78vh]' : 'max-h-[82vh]'
                } bg-white rounded-hero shadow-elevated p-5 modal-fade-in`
          } flex flex-col gap-4 overflow-y-auto no-scrollbar ${bodyClassName}`}
        >
          {isSheet && (
            <View className='w-10 h-1 rounded-full bg-black/[0.15] mx-auto -mb-1 flex-shrink-0' />
          )}
          {(title || showClose) && (
            <View className='flex items-start justify-between gap-3 flex-shrink-0'>
              <View className='min-w-0 flex-1'>
                {title && (
                  <Text className='block text-[17px] font-bold text-court-ink tracking-tight'>
                    {title}
                  </Text>
                )}
                {subtitle && (
                  <Text className='block mt-0.5 text-[12px] text-court-muted'>
                    {subtitle}
                  </Text>
                )}
              </View>
              {showClose && (
                <View
                  onClick={onClose}
                  className='w-11 h-11 -mr-2 -my-2 flex items-center justify-center flex-shrink-0 tap-pill'
                >
                  <View className='w-8 h-8 rounded-full bg-court-soft flex items-center justify-center'>
                    <X size={16} color={COLORS.court.muted} strokeWidth={2.2} />
                  </View>
                </View>
              )}
            </View>
          )}
          {children}
        </View>
      </View>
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
      <Text className='block text-[12px] font-medium text-court-muted'>{label}</Text>
      <Text className={`block mt-0.5 text-[18px] font-bold tabular-nums leading-tight ${valCls}`}>
        {value}
      </Text>
      {sub && <Text className='block mt-0.5 text-[12px] text-court-muted'>{sub}</Text>}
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
        <Trophy size={26} color={COLORS.brand[600]} strokeWidth={1.75} />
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
    <View className='fixed left-0 right-0 bottom-0 z-20 px-3 pt-5 safe-bottom-bar sticky-bottom-fade pointer-events-none'>
      <View className='pointer-events-auto rounded-[28px] ios-glass-bottom px-3.5 py-2.5'>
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

interface IntlSegmenterLike {
  new (
    locales?: string | string[],
    options?: { granularity?: 'grapheme' | 'word' | 'sentence' }
  ): {
    segment(input: string): Iterable<{ segment: string }>;
  };
}

function extractAvatarInitial(rawName: string): string {
  const cleaned = String(rawName || '')
    .replace(/^[\s\u200B-\u200D\uFEFF]+|[\s\u200B-\u200D\uFEFF]+$/g, '');
  if (!cleaned) return '球';

  const intlObj =
    typeof Intl !== 'undefined'
      ? (Intl as unknown as { Segmenter?: IntlSegmenterLike })
      : undefined;
  if (intlObj && typeof intlObj.Segmenter === 'function') {
    try {
      const segmenter = new intlObj.Segmenter('zh-CN', { granularity: 'grapheme' });
      for (const item of segmenter.segment(cleaned)) {
        const seg = item.segment.trim();
        if (seg) return seg;
      }
    } catch {
      // fall through to code-point fallback
    }
  }

  const chars = Array.from(cleaned);
  if (chars.length === 0) return '球';
  const first = chars[0];
  const second = chars[1];
  // 兼容带变体选择符 (U+FE0F) 或肤色修饰符 (U+1F3FB-U+1F3FF) 的 Emoji
  if (
    second &&
    (second === '\uFE0F' ||
      (second.codePointAt(0) !== undefined &&
        (second.codePointAt(0) as number) >= 0x1f3fb &&
        (second.codePointAt(0) as number) <= 0x1f3ff))
  ) {
    return `${first}${second}`;
  }
  return first || '球';
}

export function PlayerAvatar({
  name,
  gender = 'unknown',
  size = 'sm',
  avatarUrl
}: PlayerAvatarProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const initial = extractAvatarInitial(name);
  const cleanAvatarUrl = String(avatarUrl || '').trim();
  const hasHttpAvatar =
    /^(https?:\/\/|wxfile:\/\/|data:image\/)/i.test(cleanAvatarUrl) && !imgFailed;
  useEffect(() => {
    setImgFailed(false);
  }, [cleanAvatarUrl]);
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
          onError={() => setImgFailed(true)}
          className='w-full h-full rounded-full'
        />
      ) : (
        <Text className='leading-none'>{initial}</Text>
      )}
    </View>
  );
}

export { RollingDigits } from './RollingDigits';
export { HoldConfirmButton } from './HoldConfirmButton';
