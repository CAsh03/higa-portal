ALTER TABLE public.agency_settings ADD COLUMN IF NOT EXISTS contact_name text NOT NULL DEFAULT '';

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
    INSERT INTO public.agency_settings(id, name, contact_name, website, logo_path, currency, payment_terms, timezone, updated_at)
    VALUES (true, trim(p_details->>'agency_name'), coalesce(p_details->>'contact_name', ''), coalesce(p_details->>'agency_website', ''), nullif(p_details->>'agency_logo_path', ''), coalesce(nullif(p_details->>'currency', ''), 'USD'), coalesce(nullif(p_details->>'payment_terms', ''), 'split_50_50'), coalesce(nullif(p_details->>'timezone', ''), 'UTC'), now())
    ON CONFLICT (id) DO UPDATE SET name = excluded.name, contact_name = excluded.contact_name, website = excluded.website, logo_path = excluded.logo_path, currency = excluded.currency, payment_terms = excluded.payment_terms, timezone = excluded.timezone, updated_at = now();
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

CREATE OR REPLACE FUNCTION public.review_onboarding_request(p_request uuid, p_approve boolean, p_note text, p_target uuid)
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
      IF p_target IS NOT NULL THEN
        IF NOT EXISTS(SELECT 1 FROM public.creators WHERE id = p_target) THEN RAISE EXCEPTION 'Choose a valid creator'; END IF;
        new_id := p_target;
        UPDATE public.creators SET
          name = trim(r.details->>'display_name'), email = r.email, country = coalesce(r.details->>'country', ''), legal_name = trim(r.details->>'legal_name'), whatsapp = coalesce(r.details->>'whatsapp', ''), tiktok = coalesce(r.details->>'tiktok', ''), instagram = coalesce(r.details->>'instagram', ''),
          niches = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'niches') AS v), '{}'::text[]), languages = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'languages') AS v), '{}'::text[]), content_types = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'content_types') AS v), '{}'::text[]),
          tiktok_shop = coalesce((r.details->>'tiktok_shop')::boolean, false), paypal_email = coalesce(r.details->>'paypal_email', ''), payout_method = 'PayPal', payout_details = coalesce(r.details->>'paypal_email', ''), currency = coalesce(nullif(r.details->>'currency', ''), 'USD'), shipping_address = coalesce(r.details->>'shipping_address', ''), onboarding_completed_at = now()
        WHERE id = new_id;
      ELSE
        INSERT INTO public.creators(name, email, country, legal_name, whatsapp, tiktok, instagram, niches, languages, content_types, tiktok_shop, paypal_email, payout_method, payout_details, currency, shipping_address, onboarding_completed_at)
        VALUES (trim(r.details->>'display_name'), r.email, coalesce(r.details->>'country', ''), trim(r.details->>'legal_name'), coalesce(r.details->>'whatsapp', ''), coalesce(r.details->>'tiktok', ''), coalesce(r.details->>'instagram', ''), coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'niches') AS v), '{}'::text[]), coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'languages') AS v), '{}'::text[]), coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'content_types') AS v), '{}'::text[]), coalesce((r.details->>'tiktok_shop')::boolean, false), coalesce(r.details->>'paypal_email', ''), 'PayPal', coalesce(r.details->>'paypal_email', ''), coalesce(nullif(r.details->>'currency', ''), 'USD'), coalesce(r.details->>'shipping_address', ''), now()) RETURNING id INTO new_id;
      END IF;
      INSERT INTO public.creator_logins(creator_id, user_id) VALUES (new_id, r.user_id) ON CONFLICT DO NOTHING;
    ELSIF r.role = 'brand' THEN
      IF p_target IS NOT NULL THEN
        IF NOT EXISTS(SELECT 1 FROM public.clients WHERE id = p_target) THEN RAISE EXCEPTION 'Choose a valid brand'; END IF;
        new_id := p_target;
        UPDATE public.clients SET
          name = trim(r.details->>'brand_name'), color = coalesce(nullif(r.details->>'brand_color', ''), '#5b4ee6'), contact_name = coalesce(r.details->>'contact_name', ''), job_title = coalesce(r.details->>'job_title', ''), website = coalesce(r.details->>'website', ''), logo_path = nullif(r.details->>'logo_path', ''), category = coalesce(r.details->>'category', ''), markets = coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'markets') AS v), '{}'::text[]), tiktok_shop = coalesce((r.details->>'tiktok_shop')::boolean, false), shop_name = coalesce(r.details->>'shop_name', ''), products = coalesce(r.details->>'products', ''), billing_contact = coalesce(r.details->>'billing_contact', ''), invoice_email = coalesce(r.details->>'invoice_email', ''), onboarding_completed_at = now()
        WHERE id = new_id;
      ELSE
        INSERT INTO public.clients(name, color, contact_name, job_title, website, logo_path, category, markets, tiktok_shop, shop_name, products, billing_contact, invoice_email, onboarding_completed_at)
        VALUES (trim(r.details->>'brand_name'), coalesce(nullif(r.details->>'brand_color', ''), '#5b4ee6'), coalesce(r.details->>'contact_name', ''), coalesce(r.details->>'job_title', ''), coalesce(r.details->>'website', ''), nullif(r.details->>'logo_path', ''), coalesce(r.details->>'category', ''), coalesce((SELECT array_agg(v) FROM jsonb_array_elements_text(r.details->'markets') AS v), '{}'::text[]), coalesce((r.details->>'tiktok_shop')::boolean, false), coalesce(r.details->>'shop_name', ''), coalesce(r.details->>'products', ''), coalesce(r.details->>'billing_contact', ''), coalesce(r.details->>'invoice_email', ''), now()) RETURNING id INTO new_id;
      END IF;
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
REVOKE EXECUTE ON FUNCTION public.review_onboarding_request(uuid, boolean, text, uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.review_onboarding_request(uuid, boolean, text, uuid) TO authenticated, service_role;

CREATE OR REPLACE FUNCTION public.create_brand_team_invite(p_client_id uuid, p_email text)
RETURNS text
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE t text;
BEGIN
  IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in first'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.brand_logins WHERE client_id = p_client_id AND user_id = auth.uid()) THEN RAISE EXCEPTION 'Not your brand'; END IF;
  IF p_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' THEN RAISE EXCEPTION 'Valid email required'; END IF;
  INSERT INTO public.portal_invites(kind, client_id, email) VALUES ('brand', p_client_id, lower(trim(p_email))) RETURNING token INTO t;
  RETURN t;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.create_brand_team_invite(uuid, text) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.create_brand_team_invite(uuid, text) TO authenticated, service_role;