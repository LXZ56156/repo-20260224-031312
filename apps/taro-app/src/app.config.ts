export default defineAppConfig({
  pages: [
    'pages/home/index',
    'pages/launch/index',
    'pages/lobby/index',
    'pages/match/index',
    'pages/aa-calc/index'
  ],
  window: {
    navigationStyle: 'custom',
    backgroundTextStyle: 'dark',
    navigationBarBackgroundColor: '#ffffff',
    navigationBarTitleText: '羽球轮转助手',
    navigationBarTextStyle: 'black',
    backgroundColor: '#F3F6F8'
  }
});
