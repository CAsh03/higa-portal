CREATE TABLE public.onboarding_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE,
  email text NOT NULL,
  role text NOT NULL,
  status text NOT NULL DEFAULT 'pending',
  details jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  reviewed_by uuid,
  reviewed_at timestamptz,
  review_note text
);
GRANT SELECT ON public.onboarding_requests TO authenticated;
GRANT ALL ON public.onboarding_requests TO service_role;
ALTER TABLE public.onboarding_requests ENABLE ROW LEVEL SECURITY;
CREATE POLICY onboarding_requests_read ON public.onboarding_requests
  FOR SELECT TO authenticated
  USING (user_id = (select auth.uid()) OR (select public.manages_team()));
CREATE INDEX onboarding_requests_status_created_idx ON public.onboarding_requests (status, created_at);

CREATE TABLE public.agency_settings (
  id boolean PRIMARY KEY DEFAULT true,
  name text NOT NULL DEFAULT 'Higa',
  website text NOT NULL DEFAULT '',
  logo_path text,
  currency text NOT NULL DEFAULT 'USD',
  payment_terms text NOT NULL DEFAULT 'split_50_50',
  timezone text NOT NULL DEFAULT 'UTC',
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.agency_settings TO authenticated;
GRANT ALL ON public.agency_settings TO service_role;
ALTER TABLE public.agency_settings ENABLE ROW LEVEL SECURITY;
CREATE POLICY agency_settings_team_read ON public.agency_settings
  FOR SELECT TO authenticated
  USING ((select public.is_team(false)));

ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS legal_name text NOT NULL DEFAULT '';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS whatsapp text NOT NULL DEFAULT '';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS niches text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS languages text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS content_types text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS tiktok_shop boolean NOT NULL DEFAULT false;
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS paypal_email text NOT NULL DEFAULT '';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS currency text NOT NULL DEFAULT 'USD';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS shipping_address text NOT NULL DEFAULT '';
ALTER TABLE public.creators ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS contact_name text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS job_title text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS website text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS logo_path text;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS category text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS markets text[] NOT NULL DEFAULT '{}';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS tiktok_shop boolean NOT NULL DEFAULT false;
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS shop_name text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS products text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS billing_contact text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS invoice_email text NOT NULL DEFAULT '';
ALTER TABLE public.clients ADD COLUMN IF NOT EXISTS onboarding_completed_at timestamptz;

ALTER TABLE public.portal_invites ADD COLUMN IF NOT EXISTS team_role text;

CREATE OR REPLACE FUNCTION public.own_brand_ids()
RETURNS SETOF text
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT client_id::text FROM public.brand_logins WHERE user_id = auth.uid();
$$;
REVOKE EXECUTE ON FUNCTION public.own_brand_ids() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.own_brand_ids() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.onboarding_state()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  team_role text;
  creator_id uuid;
  client_ids uuid[];
  agency_name text;
  agency_configured boolean;
  creator_complete boolean;
  brand_complete boolean;
  money_due numeric;
  team_count integer;
  brand_team_count integer;
  team_invite_count integer;
  brand_invite_count integer;
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT role INTO team_role FROM public.team_members WHERE user_id = uid;
  SELECT cl.creator_id INTO creator_id FROM public.creator_logins cl WHERE cl.user_id = uid LIMIT 1;
  SELECT coalesce(array_agg(bl.client_id), '{}'::uuid[]) INTO client_ids FROM public.brand_logins bl WHERE bl.user_id = uid;
  SELECT name INTO agency_name FROM public.agency_settings WHERE id = true;
  agency_configured := EXISTS(SELECT 1 FROM public.agency_settings WHERE id = true);
  creator_complete := creator_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.creators c WHERE c.id = creator_id AND c.onboarding_completed_at IS NOT NULL);
  brand_complete := coalesce(array_length(client_ids, 1), 0) > 0 AND NOT EXISTS(SELECT 1 FROM public.clients c WHERE c.id = ANY(client_ids) AND c.onboarding_completed_at IS NULL);
  SELECT coalesce(sum(q.installment_due + q.bonus_due), 0) INTO money_due FROM public.payout_queue q WHERE q.creator_id = creator_id;
  SELECT count(*) INTO team_count FROM public.team_members;
  SELECT count(*) INTO brand_team_count FROM public.brand_logins bl WHERE bl.client_id = ANY(client_ids);
  SELECT count(*) INTO team_invite_count FROM public.portal_invites i WHERE i.kind = 'team' AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now();
  SELECT count(*) INTO brand_invite_count FROM public.portal_invites i WHERE i.kind = 'brand' AND i.client_id = ANY(client_ids) AND i.accepted_at IS NULL AND i.cancelled_at IS NULL AND i.expires_at > now();
  RETURN jsonb_build_object(
    'team', team_role,
    'creator', creator_id IS NOT NULL,
    'brands', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name)), '[]'::jsonb) FROM public.clients c WHERE c.id = ANY(client_ids)),
    'request', (SELECT to_jsonb(r) FROM public.onboarding_requests r WHERE r.user_id = uid),
    'agency_name', coalesce(agency_name, 'Higa'),
    'agency_configured', agency_configured,
    'agency_available', team_role = 'owner' OR NOT EXISTS(SELECT 1 FROM public.team_members),
    'creator_complete', creator_complete,
    'brand_complete', brand_complete,
    'creator_profile', (SELECT to_jsonb(c) FROM public.creators c WHERE c.id = creator_id),
    'brand_profiles', (SELECT coalesce(jsonb_agg(to_jsonb(c)), '[]'::jsonb) FROM public.clients c WHERE c.id = ANY(client_ids)),
    'money_due', coalesce(money_due, 0),
    'team_count', team_count,
    'brand_team_count', brand_team_count,
    'team_invite_count', team_invite_count,
    'brand_invite_count', brand_invite_count,
    'needs_onboarding', (team_role = 'owner' AND NOT agency_configured) OR (creator_id IS NOT NULL AND NOT creator_complete) OR (coalesce(array_length(client_ids, 1), 0) > 0 AND NOT brand_complete)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.onboarding_state() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_state() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.submit_onboarding(p_role text, p_details jsonb)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  uid uuid := auth.uid();
  user_email text;
  linked_creator uuid;
  linked_clients uuid[];
BEGIN
  IF uid IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT email INTO user_email FROM auth.users WHERE id = uid AND email_confirmed_at IS NOT NULL;
  IF user_email IS NULL THEN RAISE EXCEPTION 'Confirm your email before continuing'; END IF;
  IF p_role NOT IN ('creator', 'brand', 'agency') THEN RAISE EXCEPTION 'Choose a valid role'; END IF;
  IF p_role = 'agency' THEN
    IF NOT EXISTS(SELECT 1 FROM public.team_members WHERE user_id = uid AND role = 'owner') THEN
      RAISE EXCEPTION 'Agency access requires an invitation';
    END IF;
    IF nullif(trim(p_details->>'agency_name'), '') IS NULL THEN RAISE EXCEPTION 'Agency name is required'; END IF;
    INSERT INTO public.agency_settings(id, name, website, logo_path, currency, payment_terms, timezone, updated_at)
    VALUES (true, trim(p_details->>'agency_name'), coalesce(p_details->>'agency_website', ''), nullif(p_details->>'agency_logo_path', ''), coalesce(nullif(p_details->>'currency', ''), 'USD'), coalesce(nullif(p_details->>'payment_terms', ''), 'split_50_50'), coalesce(nullif(p_details->>'timezone', ''), 'UTC'), now())
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, website = excluded.website, logo_path = excluded.logo_path, currency = excluded.currency, payment_terms = excluded.payment_terms, timezone = excluded.timezone, updated_at = now();
    RETURN 'complete';
  END IF;
  IF p_role = 'creator' THEN
    IF nullif(trim(p_details->>'legal_name'), '') IS NULL OR nullif(trim(p_details->>'display_name'), '') IS NULL THEN
      RAISE EXCEPTION 'Full legal name and display name are required';
    END IF;
    SELECT creator_id INTO linked_creator FROM public.creator_logins WHERE user_id = uid LIMIT 1;
    IF linked_creator IS NULL THEN
      INSERT INTO public.onboarding_requests(user_id, email, role, status, details, updated_at)
      VALUES (uid, lower(user_email), 'creator', 'pending', p_details, now())
      ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, role = excluded.role, status = 'pending', details = excluded.details, updated_at = now(), reviewed_by = NULL, reviewed_at = NULL, review_note = NULL;
      RETURN 'pending';
    END IF;
    UPDATE public.creators SET
      name = trim(p_details->>'display_name'),
      legal_name = trim(p_details->>'legal_name'),
      country = coalesce(p_details->>'country', ''),
      whatsapp = coalesce(p_details->>'whatsapp', ''),
      tiktok = coalesce(p_details->>'tiktok', ''),
      instagram = coalesce(p_details->>'instagram', ''),
      niches = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(p_details->'niches') AS v), '{}'::text[]),
      languages = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(p_details->'languages') AS v), '{}'::text[]),
      content_types = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(p_details->'content_types') AS v), '{}'::text[]),
      tiktok_shop = coalesce((p_details->>'tiktok_shop')::boolean, false),
      paypal_email = coalesce(p_details->>'paypal_email', ''),
      payout_method = 'PayPal',
      payout_details = coalesce(p_details->>'paypal_email', ''),
      currency = coalesce(nullif(p_details->>'currency', ''), 'USD'),
      shipping_address = coalesce(p_details->>'shipping_address', ''),
      onboarding_completed_at = now()
    WHERE id = linked_creator;
  ELSE
    IF nullif(trim(p_details->>'brand_name'), '') IS NULL THEN RAISE EXCEPTION 'Brand name is required'; END IF;
    SELECT coalesce(array_agg(client_id), '{}'::uuid[]) INTO linked_clients FROM public.brand_logins WHERE user_id = uid;
    IF coalesce(array_length(linked_clients, 1), 0) = 0 THEN
      INSERT INTO public.onboarding_requests(user_id, email, role, status, details, updated_at)
      VALUES (uid, lower(user_email), 'brand', 'pending', p_details, now())
      ON CONFLICT (user_id) DO UPDATE SET email = excluded.email, role = excluded.role, status = 'pending', details = excluded.details, updated_at = now(), reviewed_by = NULL, reviewed_at = NULL, review_note = NULL;
      RETURN 'pending';
    END IF;
    UPDATE public.clients SET
      name = trim(p_details->>'brand_name'),
      contact_name = coalesce(p_details->>'contact_name', ''),
      job_title = coalesce(p_details->>'job_title', ''),
      website = coalesce(p_details->>'website', ''),
      logo_path = nullif(p_details->>'logo_path', ''),
      color = coalesce(nullif(p_details->>'brand_color', ''), '#5b4ee6'),
      category = coalesce(p_details->>'category', ''),
      markets = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(p_details->'markets') AS v), '{}'::text[]),
      tiktok_shop = coalesce((p_details->>'tiktok_shop')::boolean, false),
      shop_name = coalesce(p_details->>'shop_name', ''),
      products = coalesce(p_details->>'products', ''),
      billing_contact = coalesce(p_details->>'billing_contact', ''),
      invoice_email = coalesce(p_details->>'invoice_email', ''),
      onboarding_completed_at = now()
    WHERE id = ANY(linked_clients);
  END IF;
  UPDATE public.onboarding_requests SET status = 'approved', details = p_details, updated_at = now(), reviewed_at = coalesce(reviewed_at, now()) WHERE user_id = uid;
  RETURN 'complete';
END;
$$;
REVOKE EXECUTE ON FUNCTION public.submit_onboarding(text, jsonb) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.submit_onboarding(text, jsonb) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.onboarding_queue()
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.manages_team() THEN RAISE EXCEPTION 'Owner or manager required'; END IF;
  RETURN (SELECT coalesce(jsonb_agg(jsonb_build_object('id', r.id, 'email', r.email, 'role', r.role, 'details', r.details, 'created_at', r.created_at) ORDER BY r.created_at), '[]'::jsonb) FROM public.onboarding_requests r WHERE r.status = 'pending');
END;
$$;
REVOKE EXECUTE ON FUNCTION public.onboarding_queue() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.onboarding_queue() TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.review_onboarding_request(p_request uuid, p_approve boolean, p_note text DEFAULT NULL)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r public.onboarding_requests;
  new_id uuid;
BEGIN
  IF NOT public.manages_team() THEN RAISE EXCEPTION 'Owner or manager required'; END IF;
  SELECT * INTO r FROM public.onboarding_requests WHERE id = p_request FOR UPDATE;
  IF r.id IS NULL OR r.status <> 'pending' THEN RAISE EXCEPTION 'This request is no longer waiting for review'; END IF;
  IF p_approve THEN
    IF r.role = 'creator' THEN
      INSERT INTO public.creators(name, email, country, legal_name, whatsapp, tiktok, instagram, niches, languages, content_types, tiktok_shop, paypal_email, payout_method, payout_details, currency, shipping_address, onboarding_completed_at)
      VALUES (
        trim(r.details->>'display_name'), r.email, coalesce(r.details->>'country', ''), trim(r.details->>'legal_name'), coalesce(r.details->>'whatsapp', ''), coalesce(r.details->>'tiktok', ''), coalesce(r.details->>'instagram', ''),
        coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'niches') AS v), '{}'::text[]),
        coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'languages') AS v), '{}'::text[]),
        coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'content_types') AS v), '{}'::text[]),
        coalesce((r.details->>'tiktok_shop')::boolean, false), coalesce(r.details->>'paypal_email', ''), 'PayPal', coalesce(r.details->>'paypal_email', ''), coalesce(nullif(r.details->>'currency', ''), 'USD'), coalesce(r.details->>'shipping_address', ''), now()
      ) RETURNING id INTO new_id;
      INSERT INTO public.creator_logins(creator_id, user_id) VALUES (new_id, r.user_id) ON CONFLICT DO NOTHING;
    ELSIF r.role = 'brand' THEN
      INSERT INTO public.clients(name, color, contact_name, job_title, website, logo_path, category, markets, tiktok_shop, shop_name, products, billing_contact, invoice_email, onboarding_completed_at)
      VALUES (
        trim(r.details->>'brand_name'), coalesce(nullif(r.details->>'brand_color', ''), '#5b4ee6'), coalesce(r.details->>'contact_name', ''), coalesce(r.details->>'job_title', ''), coalesce(r.details->>'website', ''), nullif(r.details->>'logo_path', ''), coalesce(r.details->>'category', ''),
        coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'markets') AS v), '{}'::text[]),
        coalesce((r.details->>'tiktok_shop')::boolean, false), coalesce(r.details->>'shop_name', ''), coalesce(r.details->>'products', ''), coalesce(r.details->>'billing_contact', ''), coalesce(r.details->>'invoice_email', ''), now()
      ) RETURNING id INTO new_id;
      INSERT INTO public.brand_logins(client_id, user_id) VALUES (new_id, r.user_id) ON CONFLICT DO NOTHING;
    ELSE
      RAISE EXCEPTION 'Only creator and brand requests can be reviewed';
    END IF;
    UPDATE public.onboarding_requests SET status = 'approved', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note, updated_at = now() WHERE id = r.id;
    INSERT INTO public.portal_activity(actor_id, kind, target_id, user_id) VALUES (auth.uid(), 'onboarding_approved', r.id, r.user_id);
  ELSE
    UPDATE public.onboarding_requests SET status = 'denied', reviewed_by = auth.uid(), reviewed_at = now(), review_note = p_note, updated_at = now() WHERE id = r.id;
    INSERT INTO public.portal_activity(actor_id, kind, target_id, user_id) VALUES (auth.uid(), 'onboarding_denied', r.id, r.user_id);
  END IF;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.review_onboarding_request(uuid, boolean, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_onboarding_request(uuid, boolean, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_team_invite(p_email text, p_role text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t text;
BEGIN
  IF NOT public.manages_team() THEN RAISE EXCEPTION 'Owner or manager required'; END IF;
  IF p_role NOT IN ('manager', 'coordinator', 'viewer') OR p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Valid role and email required'; END IF;
  INSERT INTO public.portal_invites(kind, email, team_role) VALUES ('team', lower(trim(p_email)), p_role) RETURNING token INTO t;
  RETURN t;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_team_invite(text, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_team_invite(text, text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.accept_portal_invite(p_token text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE i public.portal_invites; e text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  SELECT email INTO e FROM auth.users WHERE id = auth.uid() AND email_confirmed_at IS NOT NULL;
  SELECT * INTO i FROM public.portal_invites WHERE token = p_token FOR UPDATE;
  IF i.id IS NULL OR i.accepted_at IS NOT NULL OR i.cancelled_at IS NOT NULL OR i.expires_at <= now() THEN RAISE EXCEPTION 'Invitation is invalid, expired or already used'; END IF;
  IF e IS NULL OR lower(e) <> lower(i.email) THEN RAISE EXCEPTION 'Sign in with the invited email address and confirm your email'; END IF;
  IF i.kind = 'creator' THEN
    INSERT INTO public.creator_logins(creator_id, user_id) VALUES (i.creator_id, auth.uid()) ON CONFLICT DO NOTHING;
  ELSIF i.kind = 'brand' THEN
    INSERT INTO public.brand_logins(client_id, user_id) VALUES (i.client_id, auth.uid()) ON CONFLICT DO NOTHING;
  ELSIF i.kind = 'team' THEN
    INSERT INTO public.team_members(user_id, role) VALUES (auth.uid(), coalesce(i.team_role, 'viewer')) ON CONFLICT DO NOTHING;
  ELSE
    RAISE EXCEPTION 'Unknown invitation type';
  END IF;
  UPDATE public.portal_invites SET accepted_at = now() WHERE id = i.id;
  RETURN i.kind;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.accept_portal_invite(text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.accept_portal_invite(text) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.creator_public_profile(p_creator uuid)
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT jsonb_build_object('id', c.id, 'name', c.name, 'country', c.country, 'tiktok', c.tiktok, 'instagram', c.instagram, 'niches', c.niches, 'languages', c.languages, 'content_types', c.content_types)
  FROM public.creators c
  WHERE c.id = p_creator AND c.onboarding_completed_at IS NOT NULL;
$$;
REVOKE EXECUTE ON FUNCTION public.creator_public_profile(uuid) FROM public;
GRANT EXECUTE ON FUNCTION public.creator_public_profile(uuid) TO anon, authenticated, service_role;

CREATE OR REPLACE FUNCTION public.brand_dashboard(p_client_id uuid DEFAULT NULL)
RETURNS jsonb
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE result jsonb;
BEGIN
  IF p_client_id IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.brand_logins WHERE client_id = p_client_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Not your brand'; END IF;
  WITH allowed AS (
    SELECT client_id FROM public.brand_logins WHERE user_id = auth.uid() AND (p_client_id IS NULL OR client_id = p_client_id)
  ), vs AS (
    SELECT v.*, d.creator_id FROM public.deliverables v JOIN public.deals d ON d.id = v.deal_id WHERE v.client_id IN (SELECT client_id FROM allowed) AND NOT d.is_lost
  ), cs AS (
    SELECT c.id, c.name, c.country, count(v.id) videos, count(v.id) FILTER (WHERE v.stage = 'live') live,
      coalesce(sum(v.views) FILTER (WHERE v.stage = 'live'), 0) views,
      coalesce(sum(v.likes + v.comments + v.shares + v.saves) FILTER (WHERE v.stage = 'live'), 0) engagement
    FROM public.creators c JOIN vs v ON v.creator_id = c.id GROUP BY c.id
  ), ut AS (
    SELECT count(*) creators, coalesce(sum(deal_amount), 0) expense FROM public.ugc_creators WHERE client_id IN (SELECT client_id FROM allowed)
  ), up AS (
    SELECT count(*) posts, coalesce(sum(views), 0) views FROM public.ugc_posts WHERE client_id IN (SELECT client_id FROM allowed)
  ), totals AS (
    SELECT count(DISTINCT creator_id) creators, count(*) contracted, count(*) FILTER (WHERE stage = 'live') live,
      coalesce(sum(views) FILTER (WHERE stage = 'live'), 0) views,
      coalesce(sum(likes) FILTER (WHERE stage = 'live'), 0) likes,
      coalesce(sum(comments) FILTER (WHERE stage = 'live'), 0) comments,
      coalesce(sum(shares) FILTER (WHERE stage = 'live'), 0) shares,
      coalesce(sum(saves) FILTER (WHERE stage = 'live'), 0) saves,
      coalesce(sum(cost) FILTER (WHERE stage = 'live'), 0) spend
    FROM vs
  )
  SELECT jsonb_build_object(
    'totals', (SELECT to_jsonb(t) || jsonb_build_object('committed', (SELECT coalesce(sum(a.amount), 0) FROM public.deal_allocations a JOIN public.deals d ON d.id = a.deal_id WHERE a.client_id IN (SELECT client_id FROM allowed) AND NOT d.is_lost), 'cpm', CASE WHEN t.views > 0 THEN t.spend / t.views * 1000 ELSE 0 END) FROM totals t),
    'creators', coalesce((SELECT jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'country', c.country, 'videos', c.videos, 'live', c.live, 'views', c.views, 'engagement_rate', CASE WHEN c.views > 0 THEN c.engagement / c.views * 100 ELSE 0 END)) FROM cs c), '[]'::jsonb),
    'weeks', coalesce((SELECT jsonb_agg(to_jsonb(w) ORDER BY w.week) FROM (SELECT date_trunc('week', live_at)::date week, sum(views) views FROM vs WHERE stage = 'live' GROUP BY 1) w), '[]'::jsonb),
    'videos', coalesce((SELECT jsonb_agg(jsonb_build_object('id', v.id, 'creator', c.name, 'platform', v.platform, 'date', v.live_at, 'url', v.live_url, 'views', v.views, 'engagement_rate', CASE WHEN v.views > 0 THEN (v.likes + v.comments + v.shares + v.saves)::numeric / v.views * 100 ELSE 0 END) ORDER BY v.live_at DESC) FROM vs v JOIN public.creators c ON c.id = v.creator_id WHERE v.stage = 'live'), '[]'::jsonb),
    'ugc', (SELECT to_jsonb(ut) || to_jsonb(up) FROM ut, up)
  ) INTO result;
  RETURN result;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.brand_dashboard(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.brand_dashboard(uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.creator_portal()
RETURNS jsonb
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
SELECT jsonb_build_object(
  'creators', coalesce((SELECT jsonb_agg(to_jsonb(c)) FROM public.creators c WHERE c.id IN (SELECT creator_id FROM public.creator_logins WHERE user_id = auth.uid())), '[]'::jsonb),
  'deals', coalesce((SELECT jsonb_agg(to_jsonb(d) || jsonb_build_object(
    'allocations', (SELECT coalesce(jsonb_agg(jsonb_build_object('client_id', a.client_id, 'video_count', a.video_count, 'brand', cl.name, 'color', cl.color)), '[]'::jsonb) FROM public.deal_allocations a JOIN public.clients cl ON cl.id = a.client_id WHERE a.deal_id = d.id),
    'tiers', (SELECT coalesce(jsonb_agg(to_jsonb(t) ORDER BY t.min_views), '[]'::jsonb) FROM public.deal_bonus_tiers t WHERE t.deal_id = d.id),
    'videos', (SELECT coalesce(jsonb_agg(to_jsonb(v) || jsonb_build_object('latest_submission', (SELECT to_jsonb(s) FROM public.submissions s WHERE s.deliverable_id = v.id ORDER BY s.created_at DESC, s.id DESC LIMIT 1)) ORDER BY v.id), '[]'::jsonb) FROM public.deliverables v WHERE v.deal_id = d.id),
    'payments', (SELECT coalesce(jsonb_agg(to_jsonb(p)), '[]'::jsonb) FROM public.payments p WHERE p.deal_id = d.id),
    'money', (SELECT to_jsonb(q) FROM public.payout_queue q WHERE q.deal_id = d.id)
  )) FROM public.deals d WHERE NOT d.is_lost AND d.creator_id IN (SELECT creator_id FROM public.creator_logins WHERE user_id = auth.uid())), '[]'::jsonb)
);
$$;
REVOKE EXECUTE ON FUNCTION public.creator_portal() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.creator_portal() TO authenticated, service_role;

CREATE POLICY brand_assets_team_read ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'brand-assets' AND (select public.is_team(false)));
CREATE POLICY brand_assets_team_write ON storage.objects
  FOR ALL TO authenticated
  USING (bucket_id = 'brand-assets' AND (select public.is_team(true)))
  WITH CHECK (bucket_id = 'brand-assets' AND (select public.is_team(true)));
CREATE POLICY brand_assets_brand_read ON storage.objects
  FOR SELECT TO authenticated
  USING (bucket_id = 'brand-assets' AND ((storage.foldername(name))[1] IN (SELECT public.own_brand_ids()) OR ((storage.foldername(name))[1] = 'onboarding' AND (storage.foldername(name))[2] = (select auth.uid())::text)));
CREATE POLICY brand_assets_brand_insert ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'brand-assets' AND ((storage.foldername(name))[1] IN (SELECT public.own_brand_ids()) OR ((storage.foldername(name))[1] = 'onboarding' AND (storage.foldername(name))[2] = (select auth.uid())::text)));

REVOKE ALL ON public.onboarding_requests FROM anon;
REVOKE ALL ON public.agency_settings FROM anon;
