const aaCalc = require('../../core/aaCalc');
const storage = require('../../core/storage');

const DEFAULT_COUNT = 8;

function makeDefaultParticipants(count) {
  return aaCalc.normalizeParticipants([], count);
}

function getTodayLabel() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

Page({
  data: {
    title: '羽球 AA 账单',
    courtFee: '',
    shuttleFee: '',
    extraFee: '',
    mode: 'count', // 'count' | 'roster'
    anonymousCount: DEFAULT_COUNT,
    participants: makeDefaultParticipants(DEFAULT_COUNT),
    newMemberName: '',
    payerId: '',
    recentTournamentHint: '',
    recentTournamentPlayers: [],
    result: null,
    errorText: '',
    showFormulaDetail: false,
    historyList: []
  },

  onLoad() {
    this.loadRecentTournamentRoster();
    this.setData({ historyList: aaCalc.readHistory() });
    this.recalculate();
  },

  onShow() {
    this.setData({ historyList: aaCalc.readHistory() });
  },

  loadRecentTournamentRoster() {
    try {
      const recents = typeof storage.getRecentTournamentIds === 'function'
        ? storage.getRecentTournamentIds()
        : [];
      const firstId = Array.isArray(recents) && recents.length ? recents[0] : '';
      if (!firstId || typeof storage.getLocalTournamentCache !== 'function') return;
      const doc = storage.getLocalTournamentCache(firstId);
      const players = Array.isArray(doc && doc.players) ? doc.players : [];
      if (players.length >= 2) {
        const mapped = players.map((p, idx) => ({
          id: String((p && p.id) || `t_${idx + 1}`),
          name: String((p && p.name) || '').trim() || `球友${idx + 1}`,
          weight: 1,
          adjustCents: 0
        }));
        this.setData({
          recentTournamentHint: `${String(doc.name || '最近一场比赛').slice(0, 14)}（${mapped.length}人）`,
          recentTournamentPlayers: mapped
        });
      }
    } catch (_) {
      // ignore local cache read failure
    }
  },

  onTitleInput(e) {
    this.setData({ title: String((e && e.detail && e.detail.value) || '').slice(0, 24) });
  },

  onFeeInput(e) {
    const field = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.field;
    if (!['courtFee', 'shuttleFee', 'extraFee'].includes(field)) return;
    const val = String((e && e.detail && e.detail.value) || '').trim();
    this.setData({ [field]: val }, () => this.recalculate());
  },

  onSwitchMode(e) {
    const mode = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.mode;
    if (mode !== 'count' && mode !== 'roster') return;
    const nextParticipants = mode === 'roster' && !this.data.participants.length
      ? makeDefaultParticipants(this.data.anonymousCount)
      : this.data.participants;
    this.setData({ mode, participants: nextParticipants }, () => this.recalculate());
  },

  onStepCount(e) {
    const delta = Number(e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.delta);
    if (!Number.isFinite(delta)) return;
    const next = Math.max(1, Math.min(60, Number(this.data.anonymousCount || 1) + delta));
    this.setData({ anonymousCount: next }, () => this.recalculate());
  },

  onImportRecentTournament() {
    const list = this.data.recentTournamentPlayers;
    if (!Array.isArray(list) || !list.length) {
      wx.showToast({ title: '暂无最近赛事名单', icon: 'none' });
      return;
    }
    const cloned = list.map((item) => ({ ...item }));
    this.setData({
      mode: 'roster',
      participants: cloned,
      payerId: cloned[0] ? cloned[0].id : ''
    }, () => {
      this.recalculate();
      wx.showToast({ title: `已导入 ${cloned.length} 人`, icon: 'success' });
    });
  },

  onNewMemberInput(e) {
    this.setData({ newMemberName: String((e && e.detail && e.detail.value) || '').slice(0, 20) });
  },

  onAddMember() {
    const name = String(this.data.newMemberName || '').trim();
    if (!name) {
      wx.showToast({ title: '请输入球友昵称', icon: 'none' });
      return;
    }
    const next = [
      ...this.data.participants,
      { id: `m_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, name, weight: 1, adjustCents: 0 }
    ];
    this.setData({ participants: next, newMemberName: '', mode: 'roster' }, () => this.recalculate());
  },

  onRemoveMember(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    if (!id) return;
    const next = this.data.participants.filter((item) => item.id !== id);
    const payerId = this.data.payerId === id ? '' : this.data.payerId;
    this.setData({ participants: next, payerId }, () => this.recalculate());
  },

  onCycleWeight(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    const weights = [1, 0.5, 1.5, 2];
    const next = this.data.participants.map((item) => {
      if (item.id !== id) return item;
      const idx = weights.indexOf(Number(item.weight));
      const nextWeight = weights[(idx + 1) % weights.length];
      return { ...item, weight: nextWeight };
    });
    this.setData({ participants: next }, () => this.recalculate());
  },

  onSelectPayer(e) {
    const id = e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.id;
    const nextPayer = this.data.payerId === id ? '' : id;
    this.setData({ payerId: nextPayer }, () => this.recalculate());
  },

  onToggleFormulaDetail() {
    this.setData({ showFormulaDetail: !this.data.showFormulaDetail });
  },

  recalculate() {
    const res = aaCalc.calculateAA({
      courtFeeYuan: this.data.courtFee,
      shuttleFeeYuan: this.data.shuttleFee,
      extraFeeYuan: this.data.extraFee,
      participants: this.data.mode === 'roster' ? this.data.participants : [],
      anonymousCount: this.data.anonymousCount,
      payerId: this.data.mode === 'roster' ? this.data.payerId : ''
    });
    if (!res.ok) {
      this.setData({ result: null, errorText: res.error || '请检查输入' });
      return;
    }
    this.setData({ result: res, errorText: '' });
  },

  onCopyBill() {
    const res = this.data.result;
    if (!res || !res.ok || res.totalCents <= 0) {
      wx.showToast({ title: '请先输入费用金额', icon: 'none' });
      return;
    }
    const text = aaCalc.buildBillText(res, {
      title: this.data.title || '羽球 AA 账单',
      dateLabel: getTodayLabel()
    });
    const historyList = aaCalc.saveHistoryRecord({
      title: this.data.title || '羽球 AA 账单',
      dateLabel: getTodayLabel(),
      totalText: res.totalText,
      memberCount: res.memberCount,
      perPersonApproxText: res.perPersonApproxText,
      courtFee: this.data.courtFee,
      shuttleFee: this.data.shuttleFee,
      extraFee: this.data.extraFee
    });
    this.setData({ historyList });
    wx.setClipboardData({
      data: text,
      success: () => wx.showToast({ title: '账单已复制，可直接发群', icon: 'success' })
    });
  },

  onLoadHistoryItem(e) {
    const idx = Number(e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.index);
    const item = this.data.historyList[idx];
    if (!item) return;
    this.setData({
      title: item.title || '羽球 AA 账单',
      courtFee: item.courtFee || '',
      shuttleFee: item.shuttleFee || '',
      extraFee: item.extraFee || '',
      anonymousCount: Number(item.memberCount) || DEFAULT_COUNT,
      mode: 'count'
    }, () => {
      this.recalculate();
      wx.showToast({ title: '已载入历史账单', icon: 'none' });
    });
  }
});
