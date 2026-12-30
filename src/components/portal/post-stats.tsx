import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { History, RefreshCw } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { compact, type PortalData, type Row } from '@/lib/portal';
import { rpc } from '@/lib/portal-api';
import { metrics, type Metric } from '@/lib/post-stats';
import { refreshPostStats } from '@/lib/post-stats.functions';
import { Empty, External } from './primitives';

const db = supabase as any;
const labels: Record<string, string> = { pending: 'Waiting for first check', ok: 'Up to date', review: 'Needs review', kept: 'Kept old numbers', error: "Couldn't update", unavailable: 'Post unavailable' };
const when = (value?: string | null) => (value ? new Date(value).toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' }) : 'Never');
const show = (value: number | null | undefined) => (value == null ? 'N/A' : compact(value));

async function loadStats(): Promise<Row[]> {
  const rows: Row[] = [];
  for (;;) {
    const { data, error } = await db.from('post_stats').select('*').order('deliverable_id').range(rows.length, rows.length + 999);
    if (error) throw new Error(error.message);
    rows.push(...data);
    if (data.length < 1000) return rows;
  }
}
async function loadHistory(id: string): Promise<Row[]> {
  const { data, error } = await db.from('post_stat_snapshots').select('*').eq('deliverable_id', id).order('fetched_at', { ascending: false }).limit(60);
  if (error) throw new Error(error.message);
  return data;
}

export function PostStats({ data, canWrite, onRefresh }: { data: PortalData; canWrite: boolean; onRefresh: () => void }) {
  const queryClient = useQueryClient();
  const stats = useQuery({ queryKey: ['post-stats'], queryFn: loadStats });
  const [openId, setOpenId] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const history = useQuery({ queryKey: ['post-stats', 'history', openId], queryFn: () => loadHistory(openId!), enabled: openId !== null });
  const byId = new Map((stats.data ?? []).map(s => [s['deliverable_id'], s]));
  const creatorOf = (video: Row) => data.creators.find(c => c.id === data.deals.find(d => d.id === video['deal_id'])?.['creator_id'])?.['name'] ?? 'Creator';
  const live = data.videos.filter(v => v['stage'] === 'live' && v['live_url'])
    .sort((a, b) => Number(byId.get(b.id)?.['status'] === 'review') - Number(byId.get(a.id)?.['status'] === 'review') || String(b['live_at']).localeCompare(String(a['live_at'])));

  async function run(id: string, work: () => Promise<string>) {
    setBusy(id);
    try { toast.info(await work()); } catch (e) { toast.error(e instanceof Error ? e.message : 'Could not update.'); }
    finally { setBusy(null); void queryClient.invalidateQueries({ queryKey: ['post-stats'] }); onRefresh(); }
  }
  const refresh = (id: string) => run(id, async () => {
    const r = await refreshPostStats({ data: { deliverableId: id } });
    return !r.checked ? 'Checked in the last few minutes. Try again shortly.' : r.ok ? 'Stats updated.' : r.review ? 'New numbers need your review.' : "Couldn't update. The last good numbers are still shown.";
  });
  const resolve = (id: string, accept: boolean, heldAt: string) => run(id, async () => {
    await rpc('resolve_post_stats', { p_deliverable_id: id, p_accept: accept, p_held_at: heldAt });
    return accept ? 'New numbers accepted.' : 'Kept the old numbers.';
  });

  return <section className="panel"><div className="panel-header"><div><h2>Post performance <span className="count-chip">{live.length}</span></h2><p>Checked daily for 30 days, then weekly. Unusual numbers wait for your review before they affect a bonus.</p></div></div>
    {stats.error ? <p role="alert">{stats.error.message}</p> : live.length ? <div className="table-wrap"><table><thead><tr><th>POST</th>{metrics.map(m => <th key={m}>{m.toUpperCase()}</th>)}<th>LAST UPDATED</th><th>STATUS</th><th /></tr></thead><tbody>{live.map(v => {
      const s = byId.get(v.id);
      const value = (m: Metric) => (s?.['missing']?.includes(m) || (!s?.['last_success_at'] && !v[m]) ? null : v[m]);
      const review = s?.['status'] === 'review';
      return <tr key={v.id}><td><strong>{creatorOf(v)}</strong><div className="subtext"><External url={v['live_url']}>{v['platform'] === 'tiktok' ? 'TikTok' : 'Instagram'}</External></div></td>
        {metrics.map(m => <td key={m}>{show(value(m))}{review && s['held'][m] != null && s['held'][m] !== v[m] && <div className="subtext">New: {compact(s['held'][m])}</div>}</td>)}
        <td>{when(s?.['last_success_at'])}</td><td><span className={`status ${s?.['status'] === 'ok' ? 'status-green' : review || s?.['status'] === 'error' ? 'status-amber' : 'status-neutral'}`}><i />{labels[s?.['status'] ?? 'pending']}</span>{s?.['message'] && <div className="subtext">{s['message']}</div>}</td>
        <td className="align-right">{review && <><button className="approve-button" disabled={!canWrite || busy !== null} onClick={() => resolve(v.id, true, s['held_at'])}>Accept new</button><button className="outline-button" disabled={!canWrite || busy !== null} onClick={() => resolve(v.id, false, s['held_at'])}>Keep old</button></>}
          <button className="outline-button" disabled={!canWrite || busy !== null} onClick={() => refresh(v.id)}><RefreshCw size={14} />{busy === v.id ? 'Working…' : 'Refresh now'}</button><button className="outline-button" onClick={() => setOpenId(v.id)}><History size={14} />History</button></td></tr>;
    })}</tbody></table></div> : <Empty title="No live posts yet" description="Stats start as soon as you approve a live link." />}
    <Dialog open={openId !== null} onOpenChange={open => { if (!open) setOpenId(null); }}><DialogContent className="portal-dialog"><DialogTitle>Post history</DialogTitle><DialogDescription>The latest 60 checks. N/A means the platform did not share that number.</DialogDescription>{history.isPending ? <p>Loading history…</p> : history.error ? <p role="alert">{history.error.message}</p> : history.data?.length ? <div className="table-wrap"><table><thead><tr><th>CHECKED</th>{metrics.map(m => <th key={m}>{m.toUpperCase()}</th>)}</tr></thead><tbody>{history.data.map(h => <tr key={h.id}><td>{when(h['fetched_at'])}{h['held'] && <div className="subtext">Held for review</div>}</td>{metrics.map(m => <td key={m}>{show(h[m])}</td>)}</tr>)}</tbody></table></div> : <Empty title="No checks yet" description="The first check will appear here." />}</DialogContent></Dialog>
  </section>;
}
