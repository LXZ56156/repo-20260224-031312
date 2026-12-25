import Taro from '@tarojs/taro';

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
 * 跨端复制文本并确保用户必有 Toast 反馈（兼容微信小程序与 H5 非 HTTPS/无剪贴板权限环境）。
 */
export function copyTextWithToast(
  data: string,
  successTitle: string,
  icon: 'success' | 'none' = 'none'
): void {
  const showSuccess = () => {
    Taro.showToast({ title: successTitle, icon, duration: 2000 });
  };

  try {
    Taro.setClipboardData({
      data,
      success: showSuccess,
      fail: () => {
        if (fallbackCopyInH5(data)) {
          showSuccess();
        } else {
          Taro.showToast({ title: '已生成内容，当前环境不支持自动复制', icon: 'none', duration: 2200 });
        }
      }
    });
  } catch {
    if (fallbackCopyInH5(data)) {
      showSuccess();
    } else {
      Taro.showToast({ title: '已生成内容，当前环境不支持自动复制', icon: 'none', duration: 2200 });
    }
  }
}
