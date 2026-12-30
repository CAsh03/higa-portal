import { queryOptions } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { rpc } from './portal-api';
import type { Row } from './portal';

export type OnboardingRole = 'creator' | 'brand' | 'agency';
export type OnboardingStep = 'about' | 'channels' | 'content' | 'payouts' | 'shipping' | 'brand' | 'identity' | 'shop' | 'billing' | 'team' | 'defaults';

export type OnboardingRequest = {
  id: string;
  email: string;
  role: OnboardingRole;
  status: 'pending' | 'approved' | 'denied';
  details: Record<string, unknown>;
  review_note: string | null;
  created_at: string;
};

export type OnboardingState = {
  team: string | null;
  creator: boolean;
  brands: { id: string; name: string }[];
  request: OnboardingRequest | null;
  agency_name: string;
  agency_configured: boolean;
  agency_available: boolean;
  creator_complete: boolean;
  brand_complete: boolean;
  creator_profile: Row | null;
  brand_profiles: Row[];
  money_due: number;
  team_count: number;
  brand_team_count: number;
  team_invite_count: number;
  brand_invite_count: number;
  needs_onboarding: boolean;
  agency?: Row | null;
};

export type OnboardingDetails = {
  legal_name: string;
  display_name: string;
  country: string;
  whatsapp: string;
  tiktok: string;
  instagram: string;
  niches: string;
  languages: string;
  content_types: string;
  tiktok_shop: boolean;
  paypal_email: string;
  currency: string;
  shipping_address: string;
  contact_name: string;
  job_title: string;
  brand_name: string;
  website: string;
  logo_path: string;
  brand_color: string;
  category: string;
  markets: string;
  shop_name: string;
  products: string;
  billing_contact: string;
  invoice_email: string;
  agency_name: string;
  agency_website: string;
  agency_logo_path: string;
  payment_terms: string;
  timezone: string;
  team_emails: string;
  team_role: string;
};

export type StepDefinition = { id: OnboardingStep; title: string; description: string; optional?: boolean };

export function splitList(value: string) {
  return value.split(',').map(item => item.trim()).filter(Boolean);
}

function text(source: Record<string, unknown>, key: string, fallback = '') {
  const value = source[key];
  return value === null || value === undefined ? fallback : String(value);
}

function list(source: Record<string, unknown>, key: string) {
  const value = source[key];
  return Array.isArray(value) ? value.join(', ') : text(source, key);
}

export function detailsFromState(state: OnboardingState, role: OnboardingRole): OnboardingDetails {
  const request = state.request?.role === role ? state.request.details : {};
  const profile = role === 'creator' ? state.creator_profile ?? {} : role === 'brand' ? state.brand_profiles[0] ?? {} : state.agency ?? {};
  const source: Record<string, unknown> = { ...profile, ...request };
  return {
    legal_name: text(source, 'legal_name'),
    display_name: text(source, 'display_name', role === 'creator' ? text(source, 'name') : ''),
    country: text(source, 'country'),
    whatsapp: text(source, 'whatsapp'),
    tiktok: text(source, 'tiktok'),
    instagram: text(source, 'instagram'),
    niches: list(source, 'niches'),
    languages: list(source, 'languages'),
    content_types: list(source, 'content_types'),
    tiktok_shop: source['tiktok_shop'] === true,
    paypal_email: text(source, 'paypal_email'),
    currency: text(source, 'currency', 'USD'),
    shipping_address: text(source, 'shipping_address'),
    contact_name: text(source, 'contact_name'),
    job_title: text(source, 'job_title'),
    brand_name: text(source, 'brand_name', role === 'brand' ? text(source, 'name') : ''),
    website: role === 'agency' ? text(source, 'agency_website', text(source, 'website')) : text(source, 'website'),
    logo_path: text(source, 'logo_path'),
    brand_color: text(source, 'brand_color', text(source, 'color', '#5b4ee6')),
    category: text(source, 'category'),
    markets: list(source, 'markets'),
    shop_name: text(source, 'shop_name'),
    products: text(source, 'products'),
    billing_contact: text(source, 'billing_contact'),
    invoice_email: text(source, 'invoice_email'),
    agency_name: text(source, 'agency_name', role === 'agency' ? text(source, 'name', state.agency_name) : state.agency_name),
    agency_website: text(source, 'agency_website', role === 'agency' ? text(source, 'website') : ''),
    agency_logo_path: text(source, 'agency_logo_path', role === 'agency' ? text(source, 'logo_path') : ''),
    payment_terms: text(source, 'payment_terms', 'split_50_50'),
    timezone: text(source, 'timezone', 'UTC'),
    team_emails: '',
    team_role: 'coordinator',
  };
}

export function stepsForRole(role: OnboardingRole, details: OnboardingDetails): StepDefinition[] {
  if (role === 'creator') {
    const steps: StepDefinition[] = [
      { id: 'about', title: 'About you', description: 'Your legal name is used on contracts. Your display name is what the agency sees.' },
      { id: 'channels', title: 'Channels', description: 'Add the handles where you publish content.' },
      { id: 'content', title: 'What you make', description: 'Help the agency understand your content and audience.' },
      { id: 'payouts', title: 'Getting paid', description: 'PayPal details are only needed before your first payment. You can skip this for now.', optional: true },
    ];
    if (details.tiktok_shop) steps.push({ id: 'shipping', title: 'Shipping address', description: 'Add an address for product samples from TikTok Shop campaigns.' });
    return steps;
  }
  if (role === 'brand') {
    return [
      { id: 'about', title: 'About you', description: 'Tell the agency who they will work with.' },
      { id: 'brand', title: 'Your brand', description: 'Add the basic brand details.' },
      { id: 'identity', title: 'Brand identity', description: 'Upload a private logo and describe your market.' },
      { id: 'shop', title: 'TikTok Shop', description: 'Share shop details only if they apply to your campaigns.' },
      { id: 'billing', title: 'Billing', description: 'Add the contact for invoices and billing questions.' },
      { id: 'team', title: 'Invite your team', description: 'Invite colleagues now, or finish setup and do it later. Invite links are copied, not emailed.', optional: true },
    ];
  }
  return [
    { id: 'about', title: 'About you and your agency', description: 'Add your name and the agency details used in the workspace.' },
    { id: 'defaults', title: 'Workspace defaults', description: 'Choose the defaults used for deals and reports.' },
    { id: 'team', title: 'Invite teammates', description: 'Create copyable invite links for your team. No invite emails are sent.', optional: true },
  ];
}

export function onboardingPayload(details: OnboardingDetails) {
  return {
    ...details,
    niches: splitList(details.niches),
    languages: splitList(details.languages),
    content_types: splitList(details.content_types),
    markets: splitList(details.markets),
  };
}

export function onboardingQuery() {
  return queryOptions({
    queryKey: ['onboarding-state'],
    queryFn: async (): Promise<OnboardingState> => {
      const state = await rpc<OnboardingState>('onboarding_state');
      if (!state.team) return { ...state, agency: null };
      const { data, error } = await supabase.from('agency_settings').select('*').eq('id', true).maybeSingle();
      if (error) throw new Error(error.message);
      return { ...state, agency: data ? { ...data, id: String(data.id) } : null };
    },
  });
}
