export type Platform = 'tiktok' | 'instagram';
export const metrics = ['views', 'likes', 'comments', 'shares', 'saves'] as const;
export type Metric = (typeof metrics)[number];
export type PostStats = Record<Metric, number | null>;
export type Reading = { author: string | null; stats: PostStats };
export type FailureKind = 'retry' | 'not_found' | 'bad_link' | 'service';
export class PostStatsError extends Error {
  constructor(public kind: FailureKind, message: string) { super(message); }
}

const hosts: Record<Platform, string[]> = {
  tiktok: ['tiktok.com', 'www.tiktok.com', 'm.tiktok.com', 'vm.tiktok.com', 'vt.tiktok.com'],
  instagram: ['instagram.com', 'www.instagram.com'],
};
const names: Record<Platform, string> = { tiktok: 'a TikTok', instagram: 'an Instagram' };

/** Returns the post's ID, or null for a short/share link that has to be followed first. */
export function parsePostUrl(platform: Platform, value: string): { id: string; url: string } | null {
  const bad = () => new PostStatsError('bad_link', `This is not a link to ${names[platform]} post.`);
  let url: URL;
  try { url = new URL(value); } catch { throw bad(); }
  if (url.protocol !== 'https:' || url.port || url.username || url.password || !hosts[platform].includes(url.hostname)) throw bad();
  if (platform === 'tiktok') {
    const post = /^\/@([\w.-]+)\/(video|photo)\/(\d+)\/?$/.exec(url.pathname);
    if (post) return { id: post[3]!, url: `https://www.tiktok.com/@${post[1]}/${post[2]}/${post[3]}` };
    if ((/^v[mt]\./.test(url.hostname) && /^\/\w+\/?$/.test(url.pathname)) || /^\/t\/\w+\/?$/.test(url.pathname)) return null;
  } else {
    if (/^\/share\/(?:(?:p|reel)\/)?[\w-]+\/?$/.test(url.pathname)) return null;
    const post = /^\/(?:[\w.]+\/)?(p|reel|reels|tv)\/([\w-]+)\/?$/.exec(url.pathname);
    if (post) return { id: post[2]!, url: `https://www.instagram.com/${post[1] === 'reels' ? 'reel' : post[1]}/${post[2]}/` };
  }
  throw bad();
}

// Unknown is not zero: absent, null and negative counts all become null.
const count = (n: unknown) => (typeof n === 'number' && Number.isSafeInteger(n) && n >= 0 ? n : null);

/** Reads a ScrapeCreators response. Throws if it is for a different post or has no usable numbers. */
export function parseReading(platform: Platform, id: string, body: any): Reading {
  let reading: Reading, foundId: unknown;
  if (platform === 'tiktok') {
    const post = body?.aweme_detail, s = post?.statistics;
    foundId = post?.aweme_id;
    reading = { author: post?.author?.unique_id ?? null, stats: { views: count(s?.play_count), likes: count(s?.digg_count), comments: count(s?.comment_count), shares: count(s?.share_count), saves: count(s?.collect_count) } };
  } else {
    const post = body?.data?.xdt_shortcode_media, hidden = post?.like_and_view_counts_disabled === true;
    foundId = post?.shortcode;
    // Instagram does not make share or save counts public.
    reading = { author: post?.owner?.username ?? null, stats: { views: hidden ? null : count(post?.video_play_count), likes: hidden ? null : count(post?.edge_media_preview_like?.count), comments: count(post?.edge_media_to_parent_comment?.count), shares: null, saves: null } };
  }
  if (foundId !== id) throw new PostStatsError('retry', 'The stats service returned a different post.');
  if (metrics.every(m => reading.stats[m] === null)) throw new PostStatsError('retry', 'The stats service returned no numbers.');
  return reading;
}
