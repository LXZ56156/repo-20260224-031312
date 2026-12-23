const shareMeta = require('./shareMeta');

const DEFAULT_SHARE_TITLE = '羽球轮转助手 · 羽毛球抽签排阵与打水记账';
const DEFAULT_SHARE_PATH = '/pages/home/index';

function cleanText(value) {
  return String(value || '').trim();
}

function buildDefaultShareMessage(options = {}) {
  const title = cleanText(options.title) || DEFAULT_SHARE_TITLE;
  const path = cleanText(options.path) || DEFAULT_SHARE_PATH;
  return { title, path };
}

function buildDefaultTimelineMessage(options = {}) {
  const title = cleanText(options.title) || DEFAULT_SHARE_TITLE;
  const query = cleanText(options.query);
  if (query) return { title, query };
  return { title };
}

function resolveTournamentForShare(tournament, tournamentId) {
  if (tournament && typeof tournament === 'object') {
    const id = cleanText(tournament._id || tournament.id || tournamentId);
    if (id) {
      return tournament._id ? tournament : { ...tournament, _id: id };
    }
  }
  const fallbackId = cleanText(tournamentId);
  if (fallbackId) {
    return { _id: fallbackId };
  }
  return null;
}

function buildTournamentOrDefaultShareMessage(tournament, options = {}) {
  const resolved = resolveTournamentForShare(tournament, options.tournamentId);
  if (!resolved) return buildDefaultShareMessage(options);
  const meta = shareMeta.buildShareMessage(resolved);
  return {
    title: cleanText(meta && meta.title) || DEFAULT_SHARE_TITLE,
    path: cleanText(meta && meta.path) || DEFAULT_SHARE_PATH
  };
}

function buildTournamentOrDefaultTimelineMessage(tournament, options = {}) {
  const resolved = resolveTournamentForShare(tournament, options.tournamentId);
  if (!resolved) return buildDefaultTimelineMessage(options);
  const meta = shareMeta.buildShareMessage(resolved);
  return buildDefaultTimelineMessage({
    title: cleanText(meta && meta.title) || DEFAULT_SHARE_TITLE,
    query: `tournamentId=${encodeURIComponent(resolved._id)}`
  });
}

module.exports = {
  DEFAULT_SHARE_TITLE,
  DEFAULT_SHARE_PATH,
  buildDefaultShareMessage,
  buildDefaultTimelineMessage,
  buildTournamentOrDefaultShareMessage,
  buildTournamentOrDefaultTimelineMessage
};
