export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/launch/index',
    'pages/stats/index',
    'pages/lobby/index',
    'pages/match/index',
    'pages/score/index',
    'pages/aa-calc/index',
    'pages/water/index',
    'pages/history-detail/index',
    'pages/share-entry/index'
  ],
  window: {
    navigationStyle: 'custom',
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#F3F4F6',
    navigationBarTitleText: '羽球轮转助手',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F3F4F6'
  }
});
