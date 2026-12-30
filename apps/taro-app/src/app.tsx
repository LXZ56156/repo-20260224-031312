import { PropsWithChildren } from 'react';
import Taro, { useLaunch, usePageNotFound } from '@tarojs/taro';
import {
  cloudGetUserProfile,
  cloudLogin,
  initPlatformCloud,
  isH5Preview
} from './platform/cloud';
import { ErrorBoundary } from './components/ErrorBoundary';
import { resolveLegacyPageRedirect } from './core/routeFallback';
import { profileStore } from './store/profileStore';
import './app.css';

export default function App({ children }: PropsWithChildren) {
  useLaunch(() => {
    initPlatformCloud();
    if (!isH5Preview()) {
      cloudLogin()
        .then((res) => {
          const openid = res?.ok ? String(res.data?.openid || '').trim() : '';
          if (openid) {
            profileStore.setOpenId(openid);
          }
        })
        .catch(() => {});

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

  usePageNotFound((res) => {
    const redirect = resolveLegacyPageRedirect(res?.path || '', res?.query);
    Taro.reLaunch({ url: redirect.url });
  });

  return <ErrorBoundary name='AppRoot'>{children}</ErrorBoundary>;
}
