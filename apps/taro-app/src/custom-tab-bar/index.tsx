import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { House, CirclePlus, User } from 'lucide-react-taro';
import { tabBarStore, useTabBarState } from '@/store/tabBarStore';
import './index.css';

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

export default function CustomTabBar() {
  const { selected, prevSelected, transitionId } = useTabBarState();
  const hasMoved = transitionId > 0 && prevSelected !== selected;
  const glideClass = hasMoved ? `liquid-glide-${prevSelected}-${selected}` : `liquid-pos-${selected}`;

  const handleSwitch = (index: number, url: string) => {
    if (index === selected) return;
    tabBarStore.triggerSwitch(index);
    Taro.switchTab({ url });
  };

  return (
    <View className='liquid-dock-wrap'>
      <View className='liquid-dock'>
        {/* iOS 26 确定性 6 轨原生 @keyframes 液态玻璃透镜（微信小程序 0 丢帧丝滑滑行） */}
        <View
          key={`lens-${transitionId}-${prevSelected}-${selected}`}
          className={`liquid-lens-track ${glideClass}`}
        >
          <View className={`liquid-lens-body ${hasMoved ? 'liquid-lens-morph' : ''}`}>
            <View className={`liquid-lens-sheen ${hasMoved ? 'liquid-lens-sheen-run' : ''}`} />
          </View>
        </View>

        {TAB_ITEMS.map((item, idx) => {
          const active = selected === idx;
          const IconComp = item.Icon;
          return (
            <View
              key={item.pagePath}
              onClick={() => handleSwitch(idx, item.pagePath)}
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
