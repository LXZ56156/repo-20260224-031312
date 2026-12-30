import { describe, expect, it } from 'vitest';
import { extractShareTournamentId, resolveLegacyPageRedirect } from './routeFallback';

describe('routeFallback', () => {
  describe('extractShareTournamentId', () => {
    it('follows priority order: shareCode > tournamentId > tid > tournament_id > id > scene', () => {
      expect(
        extractShareTournamentId({
          shareCode: 'sc_01',
          tournamentId: 'tid_02',
          tid: 'tid_03',
          tournament_id: 'tid_04',
          id: 'tid_05',
          scene: 'tid_06'
        })
      ).toBe('sc_01');

      expect(
        extractShareTournamentId({
          shareCode: '   ',
          tournamentId: 'tid_02',
          tid: 'tid_03',
          tournament_id: 'tid_04',
          id: 'tid_05',
          scene: 'tid_06'
        })
      ).toBe('tid_02');

      expect(
        extractShareTournamentId({
          tid: 'tid_03',
          tournament_id: 'tid_04',
          id: 'tid_05',
          scene: 'tid_06'
        })
      ).toBe('tid_03');

      expect(
        extractShareTournamentId({
          tournament_id: 'tid_04',
          id: 'tid_05',
          scene: 'tid_06'
        })
      ).toBe('tid_04');

      expect(
        extractShareTournamentId({
          id: 'tid_05',
          scene: 'tid_06'
        })
      ).toBe('tid_05');

      expect(extractShareTournamentId({ scene: 'tid_06' })).toBe('tid_06');
    });

    it('parses URL-encoded values, scene key-value pairs, and raw scene IDs', () => {
      expect(extractShareTournamentId({ tournamentId: encodeURIComponent('tour/abc 123') })).toBe(
        'tour/abc 123'
      );
      expect(extractShareTournamentId({ scene: encodeURIComponent('tid=tour_qr_01&from=poster') })).toBe(
        'tour_qr_01'
      );
      expect(extractShareTournamentId({ scene: 'shareCode=sc_qr_02&id=ignored' })).toBe(
        'sc_qr_02'
      );
      expect(extractShareTournamentId({ scene: 'raw_scene_id_99' })).toBe('raw_scene_id_99');
      expect(extractShareTournamentId({ scene: encodeURIComponent('id=undefined') })).toBe('');
      expect(extractShareTournamentId({ scene: 'tid=null&from=poster' })).toBe('');
      expect(extractShareTournamentId({ scene: 'from=poster&foo=bar' })).toBe('');
      expect(extractShareTournamentId({ id: 12345 })).toBe('12345');
      expect(extractShareTournamentId(undefined)).toBe('');
      expect(extractShareTournamentId({})).toBe('');
    });
  });

  describe('resolveLegacyPageRedirect', () => {
    it('maps all legacy v6/v7 pages to valid v7 routes without 404', () => {
      expect(resolveLegacyPageRedirect('pages/share-entry/index', { tid: 't_100' })).toEqual({
        url: '/pages/share-entry/index?tournamentId=t_100',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/share-entry/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/mine/index')).toEqual({
        url: '/pages/stats/index',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/preferences/index')).toEqual({
        url: '/pages/stats/index',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/feedback/index')).toEqual({
        url: '/pages/stats/index',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/profile/index')).toEqual({
        url: '/pages/stats/index?editProfile=1',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/create/index')).toEqual({
        url: '/pages/launch/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/schedule/index', { tournamentId: 't_200' })).toEqual({
        url: '/pages/match/index?id=t_200',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/schedule/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/ranking/index', { id: 't_300' })).toEqual({
        url: '/pages/match/index?id=t_300&tab=standings',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/ranking/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/analytics/index', { tournament_id: 't_400' })).toEqual({
        url: '/pages/history-detail/index?id=t_400',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/analytics/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/settings/index', { id: 't_500' })).toEqual({
        url: '/pages/lobby/index?id=t_500',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/settings/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/lobby/index', { id: 't_600' })).toEqual({
        url: '/pages/lobby/index?id=t_600',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/lobby/index')).toEqual({
        url: '/pages/lobby/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/match/index', { id: 't_700', tab: 'standings' })).toEqual({
        url: '/pages/match/index?id=t_700&tab=standings',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/match/index')).toEqual({
        url: '/pages/match/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('pages/water/index', { id: 't_800' })).toEqual({
        url: '/pages/water/index?id=t_800',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/water/index')).toEqual({
        url: '/pages/water/index',
        matched: true
      });

      expect(resolveLegacyPageRedirect('/pages/home/index/')).toEqual({
        url: '/pages/home/index',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/launch/index')).toEqual({
        url: '/pages/launch/index',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/stats/index', { editProfile: '1' })).toEqual({
        url: '/pages/stats/index?editProfile=1',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/history-detail/index?id=t_900')).toEqual({
        url: '/pages/history-detail/index?id=t_900',
        matched: true
      });
      expect(resolveLegacyPageRedirect('pages/history-detail/index')).toEqual({
        url: '/pages/home/index',
        matched: true
      });
    });

    it('falls back unknown paths to /pages/home/index with matched=false', () => {
      expect(resolveLegacyPageRedirect('pages/unknown-old-page/index')).toEqual({
        url: '/pages/home/index',
        matched: false
      });
      expect(resolveLegacyPageRedirect('')).toEqual({
        url: '/pages/home/index',
        matched: false
      });
    });
  });
});
