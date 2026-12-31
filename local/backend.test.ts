// @vitest-environment node
import { createClient } from '@supabase/supabase-js';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { publishableKey, sampleLogins, samplePassword, startBackend } from './backend';

const alex = '20000000-0000-0000-0000-000000000001';
const sam = '20000000-0000-0000-0000-000000000003';
const brandA = '10000000-0000-0000-0000-000000000001';
const brandB = '10000000-0000-0000-0000-000000000002';
let backend: Awaited<ReturnType<typeof startBackend>>;
const visitor = () => createClient(backend.url, publishableKey, { auth: { persistSession: false } });
async function signIn(area: keyof typeof sampleLogins) {
  const client = visitor();
  const { error } = await client.auth.signInWithPassword({ email: sampleLogins[area], password: samplePassword });
  expect(error).toBeNull();
  return client;
}
const deal = (changes: object = {}) => ({
  p_id: null, p_creator_id: sam, p_stage: 'Contract signed', p_total_amount: 1200, p_currency: 'usd', p_payment_plan: 'split_50_50', p_is_lost: false,
  p_allocations: [{ client_id: brandA, video_count: 3, amount: 900 }, { client_id: brandB, video_count: 1, amount: 300 }],
  p_tiers: [{ min_views: 10000, amount: 50 }], ...changes,
});

beforeAll(async () => { backend = await startBackend({ port: 0 }); }, 60_000);
afterAll(() => backend.close());

it('gives each sample login its own area', async () => {
  for (const area of ['agency', 'creator', 'brand'] as const) {
    const { data } = await (await signIn(area)).rpc('portal_roles');
    expect({ agency: data.team === 'owner', creator: data.creator, brand: data.brands.length > 0 }).toEqual({ agency: area === 'agency', creator: area === 'creator', brand: area === 'brand' });
  }
  const wrong = await visitor().auth.signInWithPassword({ email: sampleLogins.agency, password: 'not-the-password' });
  expect(wrong.error?.message).toBe('Invalid login credentials');
});

it('keeps private data from visitors, creators and brands', async () => {
  expect((await visitor().from('creators').select('*')).data ?? []).toEqual([]);
  for (const area of ['creator', 'brand'] as const) {
    const client = await signIn(area);
    expect((await client.from('deals').select('*')).data).toEqual([]);
    expect((await client.rpc('save_deal', deal())).error?.message).toBe('Write access required');
    expect((await client.rpc('claim_post_stats')).error?.code).toBe('42501');
  }
});

it('saves and edits a deal without losing videos', async () => {
  const agency = await signIn('agency');
  const { data: id, error } = await agency.rpc('save_deal', deal());
  expect(error).toBeNull();
  const videos = async () => (await agency.from('deliverables').select('*').eq('deal_id', id)).data!;
  const first = await videos();
  expect(first.map((v) => v.cost)).toEqual([300, 300, 300, 300]);

  const more = { p_id: id, p_allocations: [{ client_id: brandA, video_count: 5, amount: 1000 }, { client_id: brandB, video_count: 1, amount: 200 }], p_tiers: [] };
  expect((await agency.rpc('save_deal', deal(more))).error).toBeNull();
  const second = await videos();
  expect(second).toHaveLength(6);
  expect(second.map((v) => v.id)).toEqual(expect.arrayContaining(first.map((v) => v.id)));

  const fewer = await agency.rpc('save_deal', deal({ p_id: id, p_allocations: [{ client_id: brandA, video_count: 2, amount: 1000 }] }));
  expect(fewer.error?.message).toContain('Cannot reduce videos');
  expect(await videos()).toHaveLength(6);
});

it('refuses to remove a brand once its videos have started', async () => {
  const agency = await signIn('agency');
  const started = await agency.rpc('save_deal', deal({ p_id: '30000000-0000-0000-0000-000000000001', p_creator_id: alex, p_allocations: [{ client_id: brandB, video_count: 1, amount: 1 }] }));
  expect(started.error?.message).toContain('already has videos in progress');
});

it.each([
  [{ p_allocations: [] }, 'at least one brand'],
  [{ p_allocations: [{ client_id: '', video_count: 1, amount: 0 }] }, 'Choose a brand'],
  [{ p_allocations: [{ client_id: brandA, video_count: 1.5, amount: 0 }] }, 'whole number'],
  [{ p_allocations: [{ client_id: brandA, video_count: 1, amount: 0 }, { client_id: brandA, video_count: 1, amount: 0 }] }, 'only be added once'],
  [{ p_tiers: [{ min_views: 1, amount: 1 }, { min_views: 1, amount: 2 }] }, 'different view count'],
  [{ p_creator_id: '' }, 'Choose a creator'],
  [{ p_currency: 'dollars' }, '3-letter'],
])('explains a deal that cannot be saved: %j', async (changes, message) => {
  const agency = await signIn('agency');
  const before = (await agency.from('deals').select('*')).data!.length;
  expect((await agency.rpc('save_deal', deal(changes))).error?.message).toContain(message);
  expect((await agency.from('deals').select('*')).data).toHaveLength(before);
});

it('stores uploads privately for the creator and the agency', async () => {
  const creator = await signIn('creator'), path = `${alex}/draft.txt`;
  expect((await creator.storage.from('creator-uploads').upload(path, new Blob(['my draft'], { type: 'text/plain' }))).error).toBeNull();
  expect((await creator.storage.from('creator-uploads').upload(`${sam}/draft.txt`, new Blob(['x']))).error).not.toBeNull();
  const link = await (await signIn('agency')).storage.from('creator-uploads').createSignedUrl(path, 60);
  expect(await (await fetch(link.data!.signedUrl)).text()).toBe('my draft');
  expect((await (await signIn('brand')).storage.from('creator-uploads').createSignedUrl(path, 60)).error).not.toBeNull();
});

it('puts reset links in the local mailbox', async () => {
  await visitor().auth.signUp({ email: 'new@example.com', password: 'first-password' });
  await visitor().auth.resetPasswordForEmail('new@example.com', { redirectTo: 'http://localhost:3000/reset-password' });
  const page = await (await fetch(`${backend.url}/mail`)).text();
  const response = await fetch(/href="([^"]+)"/.exec(page)![1]!, { redirect: 'manual' });
  expect(response.headers.get('location')).toMatch(/^http:\/\/localhost:3000\/reset-password#access_token=.+type=recovery/);
  expect((await visitor().auth.resetPasswordForEmail('new@example.com', { redirectTo: 'https://evil.example/' })).error).not.toBeNull();
});
