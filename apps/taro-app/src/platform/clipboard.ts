import Taro from '@tarojs/taro';

interface ClipboardErrorLike {
  errMsg?: string;
  errno?: number;
  message?: string;
}

interface PrivacyContractApi {
  openPrivacyContract?: (options?: {
    fail?: () => void;
  }) => void;
}

function extractClipboardError(err: unknown): { errMsg: string; errno?: number } {
  if (!err || typeof err !== 'object') {
    return { errMsg: typeof err === 'string' ? err : '' };
  }
  const errObj = err as ClipboardErrorLike;
  return {
    errMsg: String(errObj.errMsg || errObj.message || ''),
    errno: typeof errObj.errno === 'number' ? errObj.errno : undefined
  };
}

function isPrivacyPermissionError(err: unknown): boolean {
  const { errMsg, errno } = extractClipboardError(err);
  return errno === 104 || /privacy\s*permission/i.test(errMsg);
}

function promptPrivacyAuthorization(): void {
  Taro.showModal({
    title: '需要同意隐私指引',
    content: '复制内容需先同意小程序隐私保护指引，是否前往查看并授权？',
    confirmText: '查看指引',
    cancelText: '暂不',
    success: (res) => {
      if (!res.confirm) return;
      const privacyApi = Taro as unknown as PrivacyContractApi;
      if (typeof privacyApi.openPrivacyContract === 'function') {
        privacyApi.openPrivacyContract({
          fail: () => {
            Taro.showToast({
              title: '请在微信弹窗中同意隐私指引后重试',
              icon: 'none',
              duration: 2200
            });
          }
        });
      } else {
        Taro.showToast({
          title: '请在小程序隐私弹窗中同意授权后重试',
          icon: 'none',
          duration: 2200
        });
      }
    }
  });
}

function fallbackCopyInH5(text: string): boolean {
  if (typeof document === 'undefined' || !document.body) return false;
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

/**
 * 跨端复制文本并确保用户必有反馈：
 * - 微信小程序遇到隐私拒签（errno 104 / privacy permission）时弹窗引导授权隐私协议
 * - H5 非 HTTPS 或受限环境自动降级 execCommand
 */
export function copyTextWithToast(
  data: string,
  successTitle: string,
  icon: 'success' | 'none' = 'none'
): void {
  const showSuccess = () => {
    Taro.showToast({ title: successTitle, icon, duration: 2000 });
  };

  const handleFailure = (err: unknown) => {
    if (isPrivacyPermissionError(err)) {
      promptPrivacyAuthorization();
      return;
    }
    if (fallbackCopyInH5(data)) {
      showSuccess();
    } else {
      Taro.showToast({
        title: '已生成内容，当前环境不支持自动复制',
        icon: 'none',
        duration: 2200
      });
    }
  };

  try {
    Taro.setClipboardData({
      data,
      success: showSuccess,
      fail: (err) => {
        handleFailure(err);
      }
    });
  } catch (err) {
    handleFailure(err);
  }
}
