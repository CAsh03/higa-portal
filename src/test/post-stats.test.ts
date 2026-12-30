// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePostUrl, parseReading } from '../lib/post-stats';
import { refreshPosts } from '../lib/post-stats.server';

const rpc = vi.hoisted(() => vi.fn());
vi.mock('@/integrations/supabase/client.server', () => ({ supabaseAdmin: { rpc } }));

const tiktok = (id = '123') => ({ success: true, aweme_detail: { aweme_id: id, author: { unique_id: 'alex' }, statistics: { play_count: 355687, digg_count: 44855, comment_count: 270, share_count: 3100, collect_count: 980 } } });
const instagram = (extra = {}) => ({ success: true, data: { xdt_shortcode_media: { shortcode: 'DF5s0duxDts', owner: { username: 'alex' }, video_play_count: 4651, video_view_count: 1639, edge_media_preview_like: { count: 153 }, edge_media_to_parent_comment: { count: 17 }, like_and_view_counts_disabled: false, ...extra } } });

describe('post links', () => {
  it('reads full links and drops tracking', () => {
    expect(parsePostUrl('tiktok', 'https://www.tiktok.com/@alex/video/123?is_from_webapp=1')).toEqual({ id: '123', url: 'https://www.tiktok.com/@alex/video/123' });
    expect(parsePostUrl('instagram', 'https://www.instagram.com/alex/reels/DF5s0duxDts/?igsh=x')).toEqual({ id: 'DF5s0duxDts', url: 'https://www.instagram.com/reel/DF5s0duxDts/' });
  });
  it('recognises short links', () => {
    for (const url of ['https://vm.tiktok.com/ZMabc/', 'https://www.tiktok.com/t/ZTabc/']) expect(parsePostUrl('tiktok', url)).toBeNull();
    expect(parsePostUrl('instagram', 'https://www.instagram.com/share/reel/abc')).toBeNull();
  });
  it('rejects profiles, other sites and unsafe links', () => {
    for (const url of ['https://www.tiktok.com/', 'https://www.tiktok.com/@alex', 'https://tiktok.com.evil.com/@a/video/1', 'http://www.tiktok.com/@a/video/1', 'https://www.instagram.com/reel/abc/', 'https://x@www.tiktok.com/@a/video/1', 'nope']) expect(() => parsePostUrl('tiktok', url)).toThrow('not a link to a TikTok post');
  });
});

describe('responses', () => {
  it('maps both platforms', () => {
    expect(parseReading('tiktok', '123', tiktok())).toEqual({ author: 'alex', stats: { views: 355687, likes: 44855, comments: 270, shares: 3100, saves: 980 } });
    expect(parseReading('instagram', 'DF5s0duxDts', instagram()).stats).toEqual({ views: 4651, likes: 153, comments: 17, shares: null, saves: null });
  });
  it('treats hidden and negative counts as unknown, not zero', () => {
    expect(parseReading('instagram', 'DF5s0duxDts', instagram({ like_and_view_counts_disabled: true })).stats).toMatchObject({ views: null, likes: null, comments: 17 });
    expect(parseReading('instagram', 'DF5s0duxDts', instagram({ edge_media_preview_like: { count: -1 } })).stats.likes).toBeNull();
  });
  it('rejects the wrong post and empty data', () => {
    expect(() => parseReading('tiktok', '999', tiktok())).toThrow('different post');
    expect(() => parseReading('tiktok', '123', { aweme_detail: { aweme_id: '123' } })).toThrow('no numbers');
  });
});

describe('refreshing', () => {
  const fetchMock = vi.fn();
  let claims: unknown[] = [];
  const calls = (name: string) => rpc.mock.calls.filter(c => c[0] === name).map(c => c[1]);
  beforeEach(() => {
    vi.stubGlobal('fetch', fetchMock); vi.stubEnv('SCRAPECREATORS_API_KEY', 'test');
    claims = [{ deliverable_id: 'd1', platform: 'tiktok', url: 'https://www.tiktok.com/@alex/video/123' }];
    rpc.mockImplementation(async (name: string) => ({ data: name === 'claim_post_stats' ? [...claims] : name === 'record_post_stats' ? 'ok' : null, error: null }));
  });
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.resetAllMocks(); });

  it('saves a reading', async () => {
    fetchMock.mockResolvedValue(Response.json(tiktok()));
    expect(await refreshPosts()).toEqual({ checked: 1, ok: 1, review: 0, failed: 0 });
    expect(calls('record_post_stats')[0]).toMatchObject({ p_deliverable_id: 'd1', p_author: 'alex', p_stats: { views: 355687 } });
  });
  it('follows short links without leaving the platform or sharing the key', async () => {
    claims = [{ deliverable_id: 'd1', platform: 'tiktok', url: 'https://vm.tiktok.com/ZMabc/' }];
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 301, headers: { location: 'https://evil.example/x' } }));
    await refreshPosts();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(fetchMock.mock.calls[0]![1].headers).toBeUndefined();
    expect(calls('record_post_stats_failure')[0]).toMatchObject({ p_kind: 'bad_link' });
  });
  it.each([[404, 'not_found'], [500, 'retry'], [503, 'retry'], [402, 'service'], [401, 'service']])('turns HTTP %i into %s', async (status, kind) => {
    fetchMock.mockResolvedValue(new Response('{}', { status }));
    expect((await refreshPosts()).failed).toBe(1);
    expect(calls('record_post_stats_failure')[0]).toMatchObject({ p_kind: kind });
  });
  it('stops calling the service once credits run out', async () => {
    claims = Array.from({ length: 20 }, (_, i) => ({ deliverable_id: `d${i}`, platform: 'tiktok', url: 'https://www.tiktok.com/@alex/video/123' }));
    fetchMock.mockImplementation(async () => new Response('{}', { status: 402 }));
    expect(await refreshPosts()).toEqual({ checked: 20, ok: 0, review: 0, failed: 20 });
    expect(fetchMock.mock.calls.length).toBeLessThanOrEqual(5);
    expect(calls('record_post_stats_failure')).toHaveLength(20);
  });
  it('explains a missing key without calling out', async () => {
    vi.stubEnv('SCRAPECREATORS_API_KEY', '');
    await refreshPosts();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(calls('record_post_stats_failure')[0].p_message).toContain('API key');
  });
});
