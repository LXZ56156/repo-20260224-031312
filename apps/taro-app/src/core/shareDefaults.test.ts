import { describe, expect, it } from 'vitest';
import {
  buildDefaultAppSharePayload,
  buildTournamentSharePayload,
  isShareableCloudId
} from './shareDefaults';

describe('shareDefaults', () => {
  describe('isShareableCloudId', () => {
    it('blocks empty strings and local/mock temporary prefixes', () => {
      expect(isShareableCloudId(undefined)).toBe(false);
      expect(isShareableCloudId('')).toBe(false);
      expect(isShareableCloudId('   ')).toBe(false);
      expect(isShareableCloudId('mock_sat_01')).toBe(false);
      expect(isShareableCloudId('MOCK_upper')).toBe(false);
      expect(isShareableCloudId('t_1700000000000')).toBe(false);
      expect(isShareableCloudId('T_draft')).toBe(false);
      expect(isShareableCloudId('local_draft_1')).toBe(false);
      expect(isShareableCloudId('LOCAL_99')).toBe(false);
    });

    it('allows real cloud tournament IDs', () => {
      expect(isShareableCloudId('tour_real_001')).toBe(true);
      expect(isShareableCloudId('6789abcdef0123456789abcd')).toBe(true);
      expect(isShareableCloudId('  cloud_doc_42  ')).toBe(true);
    });
  });

  describe('buildTournamentSharePayload', () => {
    it('targets /pages/share-entry/index when cloudId is shareable', () => {
      const running = buildTournamentSharePayload({
        cloudId: 'tour_real_001',
        title: '周五夜场8人转',
        status: 'running',
        playerCount: 8
      });
      expect(running).toEqual({
        title: '周五夜场8人转（8人） 激战中，点击围观记分',
        path: '/pages/share-entry/index?tournamentId=tour_real_001',
        timelineQuery: 'tournamentId=tour_real_001',
        shareable: true
      });

      const finished = buildTournamentSharePayload({
        cloudId: 'tour_real_002',
        title: '周日双打局',
        status: 'finished'
      });
      expect(finished.shareable).toBe(true);
      expect(finished.path).toBe('/pages/share-entry/index?tournamentId=tour_real_002');
      expect(finished.title).toContain('【战报】周日双打局');
    });

    it('falls back to /pages/home/index when cloudId is invalid or local', () => {
      for (const badId of ['', 'mock_sat_01', 't_12345', 'local_draft']) {
        const payload = buildTournamentSharePayload({
          cloudId: badId,
          title: '本地草稿局',
          status: 'draft',
          playerCount: 4
        });
        expect(payload).toEqual({
          title: '邀请加入「本地草稿局」（4人）',
          path: '/pages/home/index',
          timelineQuery: '',
          shareable: false
        });
      }
    });
  });

  describe('buildDefaultAppSharePayload', () => {
    it('returns valid title and path for tabs 0, 1, 2', () => {
      const tab0 = buildDefaultAppSharePayload(0);
      const tab1 = buildDefaultAppSharePayload(1);
      const tab2 = buildDefaultAppSharePayload(2);

      for (const payload of [tab0, tab1, tab2]) {
        expect(payload.title.length).toBeGreaterThan(0);
        expect(payload.path).toBe('/pages/home/index');
        expect(payload.timelineQuery).toBe('');
      }

      expect(new Set([tab0.title, tab1.title, tab2.title]).size).toBe(3);
    });
  });
});
