import { Component, type ErrorInfo, type ReactNode } from 'react';
import { View, Text } from '@tarojs/components';

interface Props {
  children: ReactNode;
  name?: string;
}

interface State {
  errorMessage: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = { errorMessage: '' };

  static getDerivedStateFromError(error: Error): State {
    return { errorMessage: error?.message || String(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.warn(
      `[ErrorBoundary:${this.props.name || 'root'}]`,
      error?.message || String(error),
      error?.stack || '',
      info?.componentStack || ''
    );
  }

  render() {
    if (this.state.errorMessage) {
      return (
        <View className='p-6 text-center'>
          <Text className='text-[14px] text-court-muted'>页面加载异常，请下拉重试</Text>
        </View>
      );
    }
    return this.props.children;
  }
}
