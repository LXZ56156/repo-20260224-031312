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
    color: '#64748B',
    selectedColor: '#18B368',
    backgroundColor: '#FFFFFF',
    borderStyle: 'black',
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
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: '羽球轮转助手',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F3F6F8'
  }
});
