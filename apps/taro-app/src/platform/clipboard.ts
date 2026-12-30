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
  let textarea: HTMLTextAreaElement | null = null;
  const previousActive =
    document.activeElement instanceof HTMLElement ? document.activeElement : null;
  try {
    textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.readOnly = true;
    textarea.setAttribute('readonly', 'true');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '-9999px';
    textarea.style.width = '1px';
    textarea.style.height = '1px';
    textarea.style.padding = '0';
    textarea.style.border = '0';
    textarea.style.fontSize = '16px';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);

    textarea.focus({ preventScroll: true });
    textarea.select();
    if (typeof textarea.setSelectionRange === 'function') {
      textarea.setSelectionRange(0, text.length);
    }

    return Boolean(document.execCommand && document.execCommand('copy'));
  } catch {
    return false;
  } finally {
    if (textarea && textarea.parentNode) {
      textarea.parentNode.removeChild(textarea);
    }
    if (previousActive && typeof previousActive.focus === 'function') {
      try {
        previousActive.focus({ preventScroll: true });
      } catch {
        // ignore focus restore failure
      }
    }
  }
}

/**
 * 跨端复制文本并确保用户必有反馈：
 * - 微信小程序遇到隐私拒签（errno 104 / privacy permission）时弹窗引导授权隐私协议
 * - H5 安全上下文优先 navigator.clipboard.writeText，非安全上下文或受限环境同步降级 execCommand，
 *   两者均不可用时明确提示手动长按复制，绝不误报成功
 */
export function copyTextWithToast(
  data: string,
  successTitle: string,
  icon: 'success' | 'none' = 'none'
): void {
  const showSuccess = () => {
    Taro.showToast({ title: successTitle, icon, duration: 2000 });
  };

  const showManualCopyHint = () => {
    Taro.showToast({
      title: '自动复制不可用，请长按内容手动复制',
      icon: 'none',
      duration: 2400
    });
  };

  if (process.env.TARO_ENV === 'h5') {
    const isSecure = typeof window === 'undefined' || window.isSecureContext !== false;
    const canUseAsyncClipboard =
      isSecure &&
      typeof navigator !== 'undefined' &&
      Boolean(navigator.clipboard) &&
      typeof navigator.clipboard.writeText === 'function';

    if (!canUseAsyncClipboard) {
      if (fallbackCopyInH5(data)) {
        showSuccess();
      } else {
        showManualCopyHint();
      }
      return;
    }

    navigator.clipboard
      .writeText(data)
      .then(() => {
        showSuccess();
      })
      .catch(() => {
        if (fallbackCopyInH5(data)) {
          showSuccess();
        } else {
          showManualCopyHint();
        }
      });
    return;
  }

  const handleWeappFailure = (err: unknown) => {
    if (isPrivacyPermissionError(err)) {
      promptPrivacyAuthorization();
      return;
    }
    showManualCopyHint();
  };

  try {
    Taro.setClipboardData({
      data,
      success: showSuccess,
      fail: (err) => {
        handleWeappFailure(err);
      }
    });
  } catch (err) {
    handleWeappFailure(err);
  }
}
