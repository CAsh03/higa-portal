import { supabaseAdmin } from '@/integrations/supabase/client.server';
import { parsePostUrl, parseReading, PostStatsError, type Platform, type Reading } from './post-stats';

type Claim = { deliverable_id: string; platform: Platform; url: string };
export type RunResult = { checked: number; ok: number; review: number; failed: number };
const db = supabaseAdmin as any;
// Changed only by `bun run local`, which serves practice numbers.
const service = () => process.env['SCRAPECREATORS_BASE_URL'] ?? 'https://api.scrapecreators.com';
const endpoints: Record<Platform, string> = {
  tiktok: '/v2/tiktok/video',
  instagram: '/v1/instagram/post',
};

async function request(url: string, init: RequestInit = {}) {
  try { return await fetch(url, { ...init, signal: AbortSignal.timeout(30_000) }); }
  catch { throw new PostStatsError('retry', 'Could not reach the service. Will try again.'); }
}

/** Follows short links by hand so every hop is checked against the platform's own domains. */
async function resolvePost(platform: Platform, link: string) {
  let current = link;
  for (let hop = 0; hop < 4; hop++) {
    const post = parsePostUrl(platform, current);
    if (post) return post;
    const response = await request(current, { redirect: 'manual' });
    const next = response.headers.get('location');
    if (!next) throw new PostStatsError('retry', 'Could not open this short link. Try the full post link.');
    current = new URL(next, current).toString();
  }
  throw new PostStatsError('bad_link', 'This short link redirects too many times. Use the full post link.');
}

export async function fetchReading(platform: Platform, link: string): Promise<Reading> {
  const key = process.env['SCRAPECREATORS_API_KEY'];
  if (!key) throw new PostStatsError('service', 'Add the ScrapeCreators API key to start automatic stats.');
  const post = await resolvePost(platform, link);
  const response = await request(`${service()}${endpoints[platform]}?url=${encodeURIComponent(post.url)}`, { headers: { 'x-api-key': key } });
  if (response.status === 401) throw new PostStatsError('service', 'The ScrapeCreators API key was rejected.');
  if (response.status === 402) throw new PostStatsError('service', 'ScrapeCreators is out of credits.');
  if (response.status === 404 || response.status === 403) throw new PostStatsError('not_found', 'Post not found. It may be private or deleted.');
  if (!response.ok) throw new PostStatsError('retry', 'The stats service had a problem. Will try again.');
  const body = await response.json().catch(() => null);
  return parseReading(platform, post.id, body);
}

async function call(name: string, args: Record<string, unknown>) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(`${name}: ${error.message}`);
  return data;
}

/** Checks due posts, or one post when an ID is given. */
export async function refreshPosts(deliverableId?: string): Promise<RunResult> {
  const queue: Claim[] = await call('claim_post_stats', { p_limit: deliverableId ? 1 : 20, p_deliverable_id: deliverableId ?? null });
  const result: RunResult = { checked: queue.length, ok: 0, review: 0, failed: 0 };
  let outage: PostStatsError | null = null;
  async function worker() {
    for (let post = queue.shift(); post; post = queue.shift()) {
      const target = { p_deliverable_id: post.deliverable_id, p_url: post.url };
      try {
        if (outage) throw outage;
        const reading = await fetchReading(post.platform, post.url);
        const status = await call('record_post_stats', { ...target, p_author: reading.author, p_stats: reading.stats });
        if (status === 'ok') result.ok++; else if (status === 'review') result.review++;
      } catch (error) {
        result.failed++;
        // A database error leaves the claim to expire, so the post is picked up again later.
        if (!(error instanceof PostStatsError)) { console.error('[post-stats]', error); continue; }
        // A bad key or empty balance affects every post, so stop calling the service.
        if (error.kind === 'service') outage = error;
        await call('record_post_stats_failure', { ...target, p_kind: error.kind, p_message: error.message }).catch(e => console.error('[post-stats]', e));
      }
    }
  }
  await Promise.all(Array.from({ length: 5 }, worker));
  return result;
}
