import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { House, CirclePlus, User } from 'lucide-react-taro';
import { tabBarStore, useTabBarSelected } from '@/store/tabBarStore';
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
          const IconComp = item.Icon;
          return (
            <View
              key={item.pagePath}
              onClick={() => handleSwitch(idx, item.pagePath)}
              className={`liquid-dock-item ${active ? 'liquid-dock-item-active' : ''}`}
            >
              <IconComp
                size={21}
                color={active ? '#34D399' : '#9CA3AF'}
                strokeWidth={active ? 2.1 : 1.75}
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
