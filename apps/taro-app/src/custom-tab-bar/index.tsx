import { View, Image, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { tabBarStore, useTabBarSelected } from '@/store/tabBarStore';
import homeIcon from '@/assets/tab-home.png';
import homeActiveIcon from '@/assets/tab-home-active.png';
import launchIcon from '@/assets/tab-launch.png';
import launchActiveIcon from '@/assets/tab-launch-active.png';
import mineIcon from '@/assets/tab-mine.png';
import mineActiveIcon from '@/assets/tab-mine-active.png';
import './index.css';

const TAB_ITEMS = [
  {
    pagePath: '/pages/home/index',
    text: '首页',
    icon: homeIcon,
    selectedIcon: homeActiveIcon
  },
  {
    pagePath: '/pages/launch/index',
    text: '发起',
    icon: launchIcon,
    selectedIcon: launchActiveIcon
  },
  {
    pagePath: '/pages/stats/index',
    text: '我的',
    icon: mineIcon,
    selectedIcon: mineActiveIcon
  }
];

export default function CustomTabBar() {
  const selected = useTabBarSelected();

  const handleSwitch = (index: number, url: string) => {
    tabBarStore.setSelected(index);
    Taro.switchTab({ url });
  };

  return (
    <View className='liquid-dock-wrap'>
      <View className='liquid-dock'>
        {TAB_ITEMS.map((item, idx) => {
          const active = selected === idx;
          return (
            <View
              key={item.pagePath}
              onClick={() => handleSwitch(idx, item.pagePath)}
              className={`liquid-dock-item ${active ? 'liquid-dock-item-active' : ''}`}
            >
              <Image
                src={active ? item.selectedIcon : item.icon}
                mode='aspectFit'
                className='liquid-dock-icon'
              />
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
