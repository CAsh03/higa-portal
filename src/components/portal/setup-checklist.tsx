import { Link } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { onboardingQuery, type OnboardingRole, type OnboardingStep } from '@/lib/onboarding';

type ChecklistItem = { key: string; label: string; description: string; step: OnboardingStep; complete: boolean };

export function SetupChecklist({ tab }: { tab: string }) {
  const query = useQuery(onboardingQuery());
  const state = query.data;
  if (!state || state.request?.status === 'pending') return null;
  const role = (tab === 'creator' || tab === 'brand' || tab === 'agency' ? tab : 'agency') as OnboardingRole;
  const items: ChecklistItem[] = [];
  if (role === 'creator') {
    const profile = state.creator_profile;
    items.push(
      { key: 'profile', label: 'Profile', description: 'Finish your legal name, display name and contact details.', step: 'about', complete: state.creator_complete },
      { key: 'channels', label: 'Channels', description: 'Add at least one TikTok or Instagram handle.', step: 'channels', complete: Boolean(profile?.['tiktok'] || profile?.['instagram']) },
    );
    if (state.money_due > 0) items.push({ key: 'payouts', label: 'Payouts', description: 'Add your PayPal email before your first payment.', step: 'payouts', complete: Boolean(profile?.['paypal_email']) });
  } else if (role === 'brand') {
    items.push(
      { key: 'profile', label: 'Profile', description: 'Finish your brand and billing details.', step: 'about', complete: state.brand_complete },
      { key: 'team', label: 'Team', description: 'Invite a colleague to help manage this brand.', step: 'team', complete: state.brand_team_count > 1 || state.brand_invite_count > 0 },
    );
  } else {
    items.push(
      { key: 'profile', label: 'Profile', description: 'Finish your agency details and workspace defaults.', step: 'about', complete: state.agency_configured },
      { key: 'team', label: 'Team', description: 'Invite a teammate and choose their role.', step: 'team', complete: state.team_count > 1 || state.team_invite_count > 0 },
    );
  }
  const incomplete = items.filter(item => !item.complete);
  if (!incomplete.length) return null;
  return <section className="panel setup-checklist"><div className="panel-header"><div><h2>Finish your setup</h2><p>Complete these when you are ready. This checklist disappears when everything is done.</p></div></div><div className="checklist-items">{incomplete.map(item => <Link key={item.key} to="/onboarding" search={{ as: role, step: item.step }} className="checklist-item"><strong>{item.label}</strong><span>{item.description}</span><span className="text-link">Continue →</span></Link>)}</div></section>;
}
