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

function triggerTabHaptic() {
  try {
    if (typeof Taro.vibrateShort === 'function') {
      void Taro.vibrateShort({ type: 'light' });
    }
  } catch {
    // ignore unsupported environment
  }
}

export default function CustomTabBar() {
  const { selected, prevSelected, transitionId } = useTabBarState();
  const [visualIndex, setVisualIndex] = useState(
    transitionId > 0 ? prevSelected : selected
  );
  const [animateGlide, setAnimateGlide] = useState(false);
  const [morphClass, setMorphClass] = useState('');
  const [pressing, setPressing] = useState(false);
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
    // 第一帧落位在 prevSelected（解决微信小程序独立实例丢过渡），下一帧弹簧滑向 selected
    setAnimateGlide(false);
    setVisualIndex(prevSelected);

    const t1 = setTimeout(() => {
      setAnimateGlide(true);
      setVisualIndex(selected);
      setMorphClass(distance >= 2 ? 'liquid-morph-far' : 'liquid-morph-near');
    }, 18);

    const t2 = setTimeout(() => {
      setMorphClass('');
    }, 480);

    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [selected, prevSelected, transitionId]);

  const handleSwitch = (index: number, url: string) => {
    if (index === selected) return;
    triggerTabHaptic();
    tabBarStore.triggerSwitch(index);
    Taro.switchTab({ url });
  };

  return (
    <View className='liquid-dock-wrap'>
      <View
        className={`liquid-dock ${pressing ? 'liquid-dock-pressing' : ''}`}
        onTouchStart={() => setPressing(true)}
        onTouchEnd={() => setPressing(false)}
        onTouchCancel={() => setPressing(false)}
      >
        {/* iOS 26 物理液态玻璃透镜滑块：弹簧位移 + 水滴拉伸果冻形变 + 镜面折射扫光 */}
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
                  color={active ? '#34D399' : 'rgba(255, 255, 255, 0.72)'}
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
