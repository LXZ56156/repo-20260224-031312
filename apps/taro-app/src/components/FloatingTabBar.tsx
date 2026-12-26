import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { House, CirclePlus, User } from 'lucide-react-taro';
import { tabBarStore, useTabBarState } from '@/store/tabBarStore';

const TAB_ITEMS = [
  {
    pagePath: '/pages/home/index',
    text: '首页',
    Icon: House
  },
  {
    pagePath: '/pages/launch/index',
    text: '发起',
    Icon: CirclePlus
  },
  {
    pagePath: '/pages/stats/index',
    text: '我的',
    Icon: User
  }
];

interface FloatingTabBarProps {
  inShell?: boolean;
}

export function FloatingTabBar({ inShell = false }: FloatingTabBarProps) {
  const { selected, prevSelected, transitionId } = useTabBarState();
  const hasMoved = transitionId > 0 && prevSelected !== selected;

  const handleSwitch = (index: number) => {
    if (index === selected) return;
    tabBarStore.triggerSwitch(index);
    if (inShell) {
      Taro.pageScrollTo({ scrollTop: 0, duration: 0 });
    } else {
      Taro.reLaunch({ url: '/pages/home/index' });
    }
  };

  return (
    <View className='fixed left-0 right-0 bottom-0 z-50 px-5 safe-bottom-bar pointer-events-none'>
      <View className='liquid-dock'>
        {/* 常驻单实例物理弹簧液态玻璃透镜（零销毁、零白闪、原生级丝滑飞跃） */}
        <View
          className='liquid-lens-track'
          style={{
            transform: `translate3d(${selected * 100}%, 0, 0)`
          }}
        >
          <View
            key={`morph-${transitionId}`}
            className={`liquid-lens-body ${hasMoved ? 'liquid-lens-morph' : ''}`}
          >
            <View className={`liquid-lens-sheen ${hasMoved ? 'liquid-lens-sheen-run' : ''}`} />
          </View>
        </View>

        {TAB_ITEMS.map((item, idx) => {
          const active = selected === idx;
          const IconComp = item.Icon;
          return (
            <View
              key={item.pagePath}
              onClick={() => handleSwitch(idx)}
              className={`liquid-dock-item ${active ? 'liquid-dock-item-active' : ''}`}
            >
              <View className={`liquid-dock-icon-wrap ${active ? 'liquid-dock-icon-active' : ''}`}>
                <IconComp
                  size={21}
                  color={active ? '#059669' : '#4B5563'}
                  strokeWidth={active ? 2.15 : 1.75}
                />
              </View>
              <Text className={`liquid-dock-label ${active ? 'liquid-dock-label-active' : ''}`}>
                {item.text}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}
