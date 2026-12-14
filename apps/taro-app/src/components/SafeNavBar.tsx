import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { isH5Preview } from '@/platform/cloud';

interface SafeNavBarProps {
  title: string;
  showBack?: boolean;
  subtitle?: string;
}

/**
 * 跨端安全导航栏：
 * - 微信小程序端：自动对齐系统状态栏与右上角胶囊安全区。
 * - H5 浏览器预览端：在右上角绘制 1:1 真实尺寸（87x32px）微信胶囊占位框，
 *   确保浏览器里就能提前发现标题/操作按钮被微信胶囊遮挡的问题。
 */
export function SafeNavBar({ title, showBack = false, subtitle }: SafeNavBarProps) {
  const h5 = isH5Preview();

  const handleBack = () => {
    Taro.navigateBack().catch(() => {
      Taro.redirectTo({ url: '/pages/home/index' });
    });
  };

  return (
    <View className='sticky top-0 z-30 bg-white/95 border-b border-court-line'>
      {/* 模拟 iOS/微信状态栏高度（44px 顶部留白） */}
      <View className='h-[44px] flex items-center justify-between px-4 text-[11px] text-court-muted select-none'>
        {h5 ? (
          <>
            <Text className='font-semibold text-court-ink'>9:41</Text>
            <Text className='text-[10px] px-2 py-0.5 rounded-full bg-brand-50 text-brand-700 font-medium'>
              H5 视觉验收模式
            </Text>
          </>
        ) : null}
      </View>

      {/* 导航主行（44px）：左侧返回+标题，小程序端右侧预留 96px 给原生胶囊，H5 端由右侧占位胶囊自然排版 */}
      <View className='h-[44px] px-4 flex items-center justify-between gap-3 relative'>
        <View className={`flex items-center gap-2 min-w-0 flex-1 ${h5 ? '' : 'pr-[96px]'}`}>
          {showBack && (
            <View
              className='w-8 h-8 -ml-1 rounded-full bg-court-bg flex items-center justify-center active:opacity-70'
              onClick={handleBack}
            >
              <Text className='text-[16px] font-bold text-court-ink leading-none'>‹</Text>
            </View>
          )}
          <View className='min-w-0'>
            <Text className='block text-[17px] font-bold text-court-ink truncate leading-tight'>
              {title}
            </Text>
            {subtitle && (
              <Text className='block text-[11px] text-court-muted truncate leading-tight mt-0.5'>
                {subtitle}
              </Text>
            )}
          </View>
        </View>

        {/* H5 端 1:1 微信胶囊占位框（87px × 32px） */}
        {h5 && (
          <View
            aria-label='WeChat Capsule Placeholder'
            className='w-[87px] h-[32px] rounded-full border border-slate-300/90 bg-slate-100/80 flex items-center justify-around px-2 flex-shrink-0 select-none'
          >
            <Text className='text-[13px] font-bold text-slate-600 tracking-widest'>•••</Text>
            <View className='w-[1px] h-4 bg-slate-300' />
            <Text className='text-[13px] text-slate-600'>◎</Text>
          </View>
        )}
      </View>
    </View>
  );
}
