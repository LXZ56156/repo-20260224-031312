#!/usr/bin/env bash

set -euo pipefail

ROOT_DIR="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT_DIR"

USE_RG=0
if command -v rg >/dev/null 2>&1; then
  USE_RG=1
fi

LEGACY_PATTERN='wx\.(getSystemInfo(Sync)?|saveFile|removeSavedFile)[[:space:]]*\('

run_legacy_scan() {
  if [[ "$USE_RG" -eq 1 ]]; then
    rg -n -g '!check-deprecated-wx-api.sh' -g '!miniprogram/miniprogram_npm/**' 'wx\.(getSystemInfo(Sync)?|saveFile|removeSavedFile)\s*\(' miniprogram tests scripts cloudfunctions
  else
    grep -rnE --exclude='check-deprecated-wx-api.sh' --exclude-dir='miniprogram_npm' "$LEGACY_PATTERN" miniprogram tests scripts cloudfunctions
  fi
}

if run_legacy_scan; then
  echo "Deprecated wx API detected. Do not use wx.getSystemInfo/getSystemInfoSync/saveFile/removeSavedFile." >&2
  echo "Use miniprogram/core/systemInfo.js or the split official APIs, plus wx.getFileSystemManager().saveFile/removeSavedFile instead." >&2
  exit 1
else
  scan_status=$?
  if [[ "$scan_status" -ne 1 ]]; then
    echo "Deprecated wx API scan failed (exit $scan_status)." >&2
    exit "$scan_status"
  fi
fi

if [[ -d "apps/taro-app/src" ]]; then
  run_taro_scan() {
    if [[ "$USE_RG" -eq 1 ]]; then
      rg -n '\bgetSystemInfoSync\b' apps/taro-app/src
    else
      grep -rnE '(^|[^A-Za-z0-9_])getSystemInfoSync([^A-Za-z0-9_]|$)' apps/taro-app/src
    fi
  }

  if run_taro_scan; then
    echo "Deprecated getSystemInfoSync detected in apps/taro-app/src. Use getWindowInfo/getDeviceInfo/windowMetrics instead." >&2
    exit 1
  else
    taro_status=$?
    if [[ "$taro_status" -ne 1 ]]; then
      echo "Deprecated getSystemInfoSync scan in apps/taro-app/src failed (exit $taro_status)." >&2
      exit "$taro_status"
    fi
  fi
fi

echo "No deprecated wx.getSystemInfo / wx.getSystemInfoSync / wx.saveFile / wx.removeSavedFile usage found."
