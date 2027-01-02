import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View, Text } from '@tarojs/components';
import Taro from '@tarojs/taro';
import { CircleAlert } from 'lucide-react-taro';
import { AppButton } from './ui';
import { COLORS } from '../theme/tokens';

interface Props {
  children: ReactNode;
  name?: string;
}

interface State {
  hasError: boolean;
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { hasError: false, errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return {
      hasError: true,
      errorMessage: error?.message || String(error)
    };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(
      `[ErrorBoundary:${this.props.name || 'root'}]`,
      error?.message || String(error),
      error?.stack || '',
      info?.componentStack || ''
    );
  }

  handleRetry = () => {
    this.setState({ hasError: false, errorMessage: '' });
  };

  handleGoHome = () => {
    this.setState({ hasError: false, errorMessage: '' });
    Taro.reLaunch({ url: '/pages/home/index' }).catch(() => {});
  };

  render() {
    if (this.state.hasError) {
      return (
        <View className='min-h-screen bg-court-bg flex items-center justify-center px-6 py-12'>
          <View className='w-full max-w-[340px] hero-jade-surface rounded-hero p-6 flex flex-col items-center text-center gap-4'>
            <View className='w-14 h-14 rounded-[18px] bg-rose-50 border border-rose-200/70 flex items-center justify-center'>
              <CircleAlert size={26} color={COLORS.accent.rose} strokeWidth={1.85} />
            </View>
            <View className='flex flex-col gap-1.5'>
              <Text className='block text-[18px] font-bold text-court-ink tracking-tight'>
                页面遇到一点小状况
              </Text>
              <Text className='block text-[13px] text-court-muted leading-relaxed'>
                数据未受影响，请重试加载或返回首页继续使用
              </Text>
            </View>
            <View className='w-full flex flex-col gap-2.5 pt-1'>
              <AppButton variant='primary' size='md' block onClick={this.handleRetry}>
                重试加载
              </AppButton>
              <AppButton variant='secondary' size='md' block onClick={this.handleGoHome}>
                返回首页
              </AppButton>
            </View>
          </View>
        </View>
      );
    }
    return this.props.children;
  }
}
