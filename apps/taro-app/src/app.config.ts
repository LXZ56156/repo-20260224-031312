export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/launch/index',
    'pages/stats/index',
    'pages/lobby/index',
    'pages/match/index',
    'pages/aa-calc/index',
    'pages/water/index',
    'pages/history-detail/index'
  ],
  tabBar: {
    custom: true,
    color: '#8E8E93',
    selectedColor: '#10B96B',
    backgroundColor: '#FFFFFF',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/home/index',
        text: '首页',
        iconPath: 'assets/tab-home.png',
        selectedIconPath: 'assets/tab-home-active.png'
      },
      {
        pagePath: 'pages/launch/index',
        text: '发起',
        iconPath: 'assets/tab-launch.png',
        selectedIconPath: 'assets/tab-launch-active.png'
      },
      {
        pagePath: 'pages/stats/index',
        text: '我的',
        iconPath: 'assets/tab-mine.png',
        selectedIconPath: 'assets/tab-mine-active.png'
      }
    ]
  },
  window: {
    navigationStyle: 'custom',
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#F2F2F7',
    navigationBarTitleText: '羽球轮转助手',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F2F2F7'
  }
});
