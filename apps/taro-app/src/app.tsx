import { PropsWithChildren } from 'react';
import { useLaunch } from '@tarojs/taro';
import { initPlatformCloud } from './platform/cloud';
import './app.css';

export default function App({ children }: PropsWithChildren) {
  useLaunch(() => {
    initPlatformCloud();
  });

  return children;
}
