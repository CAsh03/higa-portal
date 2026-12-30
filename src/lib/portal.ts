export type Row = { id: string; [key: string]: any };
export type PortalData = { clients: Row[]; creators: Row[]; deals: Row[]; videos: Row[]; reviews: Row[]; payouts: Row[]; payments: Row[]; team: Row[]; ugc: Row[]; ugcPosts: Row[] };
export const money = (n: number, currency = 'USD') => new Intl.NumberFormat('en-US', { style: 'currency', currency, maximumFractionDigits: 0 }).format(n || 0);
export const compact = (n: number) => new Intl.NumberFormat('en-US', { notation: 'compact', maximumFractionDigits: 1 }).format(n || 0);
export const statusLabel: Record<string, string> = { awaiting_draft: 'Awaiting draft', revision_requested: 'Changes requested', draft_received: 'In review', approved: 'Approved', live: 'Live', pending: 'In review', changes_requested: 'Changes requested', done: 'Paid', due: 'Due' };
export function installmentDue(total: number, plan: string, stages: string[], paid: number, lost = false) {
  if (lost || !stages.length) return 0;
  const allLive = stages.every(s => s === 'live');
  const draftsIn = stages.every(s => ['draft_received', 'approved', 'live'].includes(s));
  const earned = plan === 'upfront' || allLive ? total : plan === 'split_50_50' && draftsIn ? total / 2 : 0;
  return Math.max(0, earned - paid);
}
export function bonusDue(videos: { stage: string; views: number }[], tiers: { min_views: number; amount: number }[], paid: number) {
  return Math.max(0, videos.filter(v => v.stage === 'live').reduce((sum, v) => sum + (tiers.filter(t => t.min_views <= v.views).sort((a, b) => b.min_views - a.min_views)[0]?.amount ?? 0), 0) - paid);
}
export function allowedSubmission(stage: string, kind: string) { return kind === 'live' ? stage === 'approved' : kind === 'draft' && ['awaiting_draft', 'revision_requested', 'draft_received'].includes(stage); }
export function validHttps(url: string) { return /^https:\/\/[^\s]+$/.test(url); }
export function csvCell(value: unknown) { return `"${String(value ?? '').replaceAll('"', '""')}"`; }
export function payoutCsv(rows: Row[]) { return ['email,amount,currency,deal id,note', ...rows.filter(r => r['installment_due'] + r['bonus_due'] > 0).map(r => [r['email'], (r['installment_due'] + r['bonus_due']).toFixed(2), r['currency'], r['deal_id'], 'Creator campaign payout'].map(csvCell).join(','))].join('\n'); }
