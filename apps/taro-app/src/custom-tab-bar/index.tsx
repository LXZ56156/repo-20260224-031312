import { useEffect, useRef, useState } from 'react';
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
  const [visualIndex, setVisualIndex] = useState(
    transitionId > 0 ? prevSelected : selected
  );
  const [animateGlide, setAnimateGlide] = useState(false);
  const [morphClass, setMorphClass] = useState('');
  const lastHandledIdRef = useRef(-1);

  useEffect(() => {
    if (transitionId === 0) {
      setVisualIndex(selected);
      setAnimateGlide(false);
      return;
    }
    if (lastHandledIdRef.current === transitionId) return;
    lastHandledIdRef.current = transitionId;

    const distance = Math.abs(selected - prevSelected);
    // 首帧稳态落位在 prevSelected，下一帧平滑飞向 selected（解决微信独立实例丢过渡）
    setAnimateGlide(false);
    setVisualIndex(prevSelected);

    const t1 = setTimeout(() => {
      setAnimateGlide(true);
      setVisualIndex(selected);
      setMorphClass(distance >= 2 ? 'liquid-morph-far' : 'liquid-morph-near');
    }, 18);

    const t2 = setTimeout(() => {
      setMorphClass('');
    }, 440);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [selected, prevSelected, transitionId]);

  const handleSwitch = (index: number, url: string) => {
    if (index === selected) return;
    tabBarStore.triggerSwitch(index);
    Taro.switchTab({ url });
  };

  return (
    <View className='liquid-dock-wrap'>
      <View className='liquid-dock'>
        {/* iOS 26 Crystal Clear 高透液态玻璃透镜滑块 */}
        <View
          className={`liquid-lens-track ${animateGlide ? 'liquid-lens-track-animate' : ''}`}
          style={{
            transform: `translate3d(${visualIndex * 100}%, 0, 0)`
          }}
        >
          <View className={`liquid-lens-body ${morphClass}`}>
            <View className={`liquid-lens-sheen ${morphClass ? 'liquid-lens-sheen-run' : ''}`} />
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
                  color={active ? '#059669' : '#374151'}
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
