import path from 'node:path';
import { defineConfig, type UserConfigExport } from '@tarojs/cli';
import tailwindcss from 'tailwindcss';
import type { UserConfig } from 'vite';
import { UnifiedViteWeappTailwindcssPlugin } from 'weapp-tailwindcss/vite';
import devConfig from './dev';
import prodConfig from './prod';

export default defineConfig<'vite'>(async (merge) => {
  const isWeapp = process.env.TARO_ENV === 'weapp';
  const baseConfig: UserConfigExport<'vite'> = {
    projectName: 'badminton-miniapp-v7',
    date: '2026-12-14',
    designWidth: 375,
    deviceRatio: {
      640: 2.34 / 2,
      750: 1,
      375: 2,
      828: 1.81 / 2
    },
    sourceRoot: 'src',
    outputRoot: `dist/${process.env.TARO_ENV || 'h5'}`,
    plugins: ['@tarojs/plugin-framework-react'],
    defineConstants: {},
    alias: {
      '@': path.resolve(__dirname, '..', 'src')
    },
    copy: {
      patterns: [
        { from: 'src/assets/', to: `dist/${process.env.TARO_ENV || 'h5'}/assets/` }
      ],
      options: {}
    },
    framework: 'react',
    compiler: {
      type: 'vite',
      vitePlugins: [
        {
          name: 'taro-tailwindcss-postcss-loader',
          config(viteConfig: UserConfig) {
            if (typeof viteConfig.css?.postcss === 'object') {
              viteConfig.css.postcss.plugins?.unshift(tailwindcss());
            }
          }
        },
        ...(isWeapp
          ? [
              UnifiedViteWeappTailwindcssPlugin({
                rem2rpx: true,
                disabled: false
              })
            ]
          : [])
      ]
    },
    mini: {
      postcss: {
        pxtransform: {
          enable: true,
          config: {}
        },
        cssModules: {
          enable: false
        }
      }
    },
    h5: {
      publicPath: '/',
      staticDirectory: 'static',
      devServer: {
        port: 10086,
        host: '127.0.0.1'
      },
      postcss: {
        autoprefixer: {
          enable: true,
          config: {}
        },
        cssModules: {
          enable: false
        }
      }
    }
  };

  if (process.env.NODE_ENV === 'development') {
    return merge({}, baseConfig, devConfig);
  }
  return merge({}, baseConfig, prodConfig);
});
