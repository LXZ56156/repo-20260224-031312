import { PropsWithChildren } from 'react';
import { useLaunch } from '@tarojs/taro';
import { cloudGetUserProfile, initPlatformCloud, isH5Preview } from './platform/cloud';
import { profileStore } from './store/profileStore';
import './app.css';

export default function App({ children }: PropsWithChildren) {
  useLaunch(() => {
    initPlatformCloud();
    if (!isH5Preview()) {
      cloudGetUserProfile()
        .then((res) => {
          const remote = res.data?.profile;
          if (res.ok && remote && remote.nickName) {
            profileStore.hydrateFromCloud({
              nickName: remote.nickName,
              gender: remote.gender,
              avatar: remote.avatar
            });
          }
        })
        .catch(() => {});
    }
  });

  return children;
}
