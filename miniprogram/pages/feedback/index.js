const cloud = require('../../core/cloud');
const actionGuard = require('../../core/actionGuard');
const clientRequest = require('../../core/clientRequest');
const profileCore = require('../../core/profile');
const { resolveFeedbackGate } = require('./gate');
const shareDefaults = require('../../core/shareDefaults');

Page({
  data: {
    blocked: false,
    blockNeedProfile: false,
    blockTitle: '',
    blockMessage: '',
    categoryOptions: ['功能问题', '体验建议', '排程问题', '其他'],
    categoryIndex: 0,
    content: '',
    contentLength: 0,
    submitting: false
  },

  async onLoad() {
    this._lifecycleGeneration = 0;
    await this.ensureFeedbackReady();
  },

  onHide() {
    this._lifecycleGeneration = Number(this._lifecycleGeneration || 0) + 1;
  },

  onUnload() {
    this._lifecycleGeneration = Number(this._lifecycleGeneration || 0) + 1;
  },

  async ensureFeedbackReady() {
    const gate = await profileCore.ensureProfileForAction('feedback', '/pages/feedback/index');
    const gateState = resolveFeedbackGate(gate);
    this.setData(gateState);
    if (!gate.ok) {
      return false;
    }
    return true;
  },

  onGoCompleteProfile() {
    wx.navigateTo({
      url: profileCore.buildProfileUrl('/pages/feedback/index')
    });
  },

  async onRetryReady() {
    await this.ensureFeedbackReady();
  },

  onPickCategory(e) {
    this.setData({ categoryIndex: Number(e.detail.value || 0) });
  },

  onContentInput(e) {
    const content = String(e.detail.value || '');
    this.setData({
      content,
      contentLength: content.length
    });
  },

  async onSubmit(options = {}) {
    if (this.data.blocked) return;
    const content = String(this.data.content || '').trim();
    if (content.length < 10) {
      wx.showToast({ title: '反馈内容至少10字', icon: 'none' });
      return;
    }
    const actionKey = 'feedback:submit';
    const clientRequestId = clientRequest.resolveClientRequestId(options.clientRequestId, 'feedback');
    const lifecycleGeneration = Number(this._lifecycleGeneration || 0);
    if (actionGuard.isBusy(actionKey)) return;

    return actionGuard.runWithCriticalPageBusy(this, 'submitting', actionKey, async () => {
      wx.showLoading({ title: '提交中...' });
      try {
        const res = cloud.assertWriteResult(await cloud.call('feedbackSubmit', {
          category: this.data.categoryOptions[this.data.categoryIndex] || '其他',
          content,
          clientRequestId
        }), '提交失败');
        wx.hideLoading();
        if (Number(this._lifecycleGeneration || 0) !== lifecycleGeneration) return;
        wx.showModal({
          title: '提交成功',
          content: `反馈编号：${res && res.feedbackId ? res.feedbackId : '已记录'}`,
          showCancel: false,
          success: () => {
            if (Number(this._lifecycleGeneration || 0) !== lifecycleGeneration) return;
            this.setData({
              content: '',
              contentLength: 0
            });
          }
        });
      } catch (e) {
        wx.hideLoading();
        if (Number(this._lifecycleGeneration || 0) !== lifecycleGeneration) return;
        wx.showToast({ title: cloud.getUnifiedErrorMessage(e, '提交失败'), icon: 'none' });
      }
    });
  },

  onShareAppMessage() {
    return shareDefaults.buildDefaultShareMessage();
  },

  onShareTimeline() {
    return shareDefaults.buildDefaultTimelineMessage();
  }
});
