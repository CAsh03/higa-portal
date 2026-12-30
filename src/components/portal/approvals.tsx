import { useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { rpc } from '@/lib/portal-api';
import type { PortalData, Row } from '@/lib/portal';
import { Choice, Empty } from './primitives';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';

export function ApprovalRequests({ data }: { data: PortalData }) {
  const queryClient = useQueryClient();
  const query = useQuery({ queryKey: ['onboarding-queue'], queryFn: () => rpc<Row[]>('onboarding_queue') });
  const [review, setReview] = useState<{ request: Row; approve: boolean } | null>(null);
  const [target, setTarget] = useState('new');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);

  function open(request: Row, approve: boolean) {
    setReview({ request, approve });
    setTarget('new');
    setNote('');
  }

  async function submit() {
    if (!review) return;
    setBusy(true);
    try {
      await rpc('review_onboarding_request', {
        p_request: review.request.id,
        p_approve: review.approve,
        p_note: note.trim() || null,
        p_target: review.approve && target !== 'new' ? target : null,
      });
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ['onboarding-queue'] }),
        queryClient.invalidateQueries({ queryKey: ['workspace'] }),
        queryClient.invalidateQueries({ queryKey: ['onboarding-state'] }),
      ]);
      toast.success(review.approve ? 'Access approved.' : 'Request denied and recorded.');
      setReview(null);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Could not review this request.');
    } finally {
      setBusy(false);
    }
  }

  const requests = query.data ?? [];
  const role = review?.request['role'] === 'brand' ? 'brand' : 'creator';
  const records = role === 'brand' ? data.clients : data.creators;
  return <section className="panel approvals-panel"><div className="panel-header"><div><h2>Access requests</h2><p>Approve or deny uninvited creators and brands. Approval can link an existing record or create one.</p></div></div>{query.isPending ? <p>Loading access requests…</p> : query.error ? <p role="alert">{query.error.message}</p> : requests.length ? <div className="table-wrap"><table><thead><tr><th>EMAIL</th><th>ROLE</th><th>REQUESTED</th><th>NAME</th><th>ACTIONS</th></tr></thead><tbody>{requests.map(request => <tr key={request.id}><td>{request['email']}</td><td>{request['role'] === 'brand' ? 'Brand' : 'Creator'}</td><td>{new Date(request['created_at']).toLocaleDateString()}</td><td>{request['details']?.['display_name'] ?? request['details']?.['brand_name'] ?? '—'}</td><td><div className="login-actions"><Button type="button" variant="outline" disabled={busy} onClick={() => open(request, true)}>Approve</Button><Button type="button" variant="outline" disabled={busy} onClick={() => open(request, false)}>Deny</Button></div></td></tr>)}</tbody></table></div> : <Empty title="No access requests" description="New creator and brand requests will appear here. Next step: share an invite link when someone is ready to join." />}<Dialog open={Boolean(review)} onOpenChange={openState => { if (!openState) setReview(null); }}><DialogContent className="portal-dialog"><DialogTitle>{review?.approve ? 'Approve access' : 'Deny access'}</DialogTitle><DialogDescription>{review?.approve ? 'Link this person to an existing record, or create a new one from their submitted details.' : 'The decision is recorded. The person can submit updated details later.'}</DialogDescription>{review?.approve && <div><Label htmlFor="approval-target">{role === 'brand' ? 'Brand record' : 'Creator record'}</Label><Choice label="Approval record" value={target} onChange={setTarget} options={[{ value: 'new', label: `Create a new ${role}` }, ...records.map(record => ({ value: record.id, label: record['name'] }))]} /></div>}<div><Label htmlFor="approval-note">Review note (optional)</Label><Textarea id="approval-note" value={note} onChange={event => setNote(event.target.value)} placeholder="Add a note for the record" /></div><Button type="button" disabled={busy} onClick={submit}>{busy ? 'Saving…' : review?.approve ? 'Approve access' : 'Deny request'}</Button></DialogContent></Dialog></section>;
}
