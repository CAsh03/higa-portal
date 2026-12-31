-- Saves a deal, its brand allocations and its bonus tiers in one step.
-- Runs as the signed-in user, so row level security still applies.
CREATE FUNCTION public.save_deal(
  p_id uuid, p_creator_id text, p_stage text, p_total_amount numeric, p_currency text,
  p_payment_plan text, p_is_lost boolean, p_allocations jsonb, p_tiers jsonb
) RETURNS uuid
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
  deal deals;
  creator uuid;
  code text := upper(trim(coalesce(p_currency, '')));
  item jsonb;
  gone record;
BEGIN
  IF NOT is_team(true) THEN RAISE EXCEPTION 'Write access required'; END IF;
  IF nullif(p_creator_id, '') IS NULL THEN RAISE EXCEPTION 'Choose a creator'; END IF;
  creator := p_creator_id::uuid;
  IF p_total_amount IS NULL OR p_total_amount < 0 THEN RAISE EXCEPTION 'Enter a total amount of 0 or more'; END IF;
  IF code !~ '^[A-Z]{3}$' THEN RAISE EXCEPTION 'Use a 3-letter currency code, such as USD'; END IF;

  IF jsonb_typeof(p_allocations) IS DISTINCT FROM 'array' OR jsonb_array_length(p_allocations) = 0 THEN
    RAISE EXCEPTION 'Add at least one brand allocation';
  END IF;
  FOR item IN SELECT value FROM jsonb_array_elements(p_allocations) LOOP
    IF nullif(item->>'client_id', '') IS NULL THEN RAISE EXCEPTION 'Choose a brand for every allocation'; END IF;
    IF coalesce((item->>'video_count')::numeric, 0) NOT BETWEEN 1 AND 500 OR (item->>'video_count')::numeric % 1 <> 0 THEN
      RAISE EXCEPTION 'Each brand needs a whole number of videos, from 1 to 500';
    END IF;
    IF coalesce((item->>'amount')::numeric, -1) < 0 THEN RAISE EXCEPTION 'Enter an amount of 0 or more for every brand'; END IF;
  END LOOP;
  IF (SELECT count(*) <> count(DISTINCT value->>'client_id') FROM jsonb_array_elements(p_allocations)) THEN
    RAISE EXCEPTION 'Each brand can only be added once per deal';
  END IF;

  FOR item IN SELECT value FROM jsonb_array_elements(coalesce(p_tiers, '[]')) LOOP
    IF coalesce((item->>'min_views')::numeric, -1) < 0 OR (item->>'min_views')::numeric % 1 <> 0
      OR coalesce((item->>'amount')::numeric, -1) < 0 THEN
      RAISE EXCEPTION 'Bonus tiers need whole view counts and amounts of 0 or more';
    END IF;
  END LOOP;
  IF (SELECT count(*) <> count(DISTINCT (value->>'min_views')::numeric) FROM jsonb_array_elements(coalesce(p_tiers, '[]'))) THEN
    RAISE EXCEPTION 'Each bonus tier needs a different view count';
  END IF;

  IF p_id IS NULL THEN
    INSERT INTO deals(creator_id, stage, total_amount, currency, payment_plan, is_lost)
    VALUES (creator, p_stage, p_total_amount, code, p_payment_plan, coalesce(p_is_lost, false))
    RETURNING * INTO deal;
  ELSE
    SELECT * INTO deal FROM deals WHERE id = p_id FOR UPDATE;
    IF deal.id IS NULL THEN RAISE EXCEPTION 'Deal not found'; END IF;
    IF deal.creator_id <> creator AND (
      EXISTS (SELECT 1 FROM payments WHERE deal_id = deal.id)
      OR EXISTS (SELECT 1 FROM submissions s JOIN deliverables v ON v.id = s.deliverable_id WHERE v.deal_id = deal.id)
    ) THEN
      RAISE EXCEPTION 'This deal already has submissions or payments, so its creator cannot change';
    END IF;
    UPDATE deals SET creator_id = creator, stage = p_stage, total_amount = p_total_amount, currency = code,
      payment_plan = p_payment_plan, is_lost = coalesce(p_is_lost, false)
    WHERE id = deal.id;
  END IF;

  -- A brand can be swapped out only while none of its videos has been started.
  FOR gone IN
    SELECT a.client_id, c.name FROM deal_allocations a JOIN clients c ON c.id = a.client_id
    WHERE a.deal_id = deal.id
      AND a.client_id NOT IN (SELECT (value->>'client_id')::uuid FROM jsonb_array_elements(p_allocations))
  LOOP
    PERFORM 1 FROM deliverables WHERE deal_id = deal.id AND client_id = gone.client_id FOR UPDATE;
    IF EXISTS (
      SELECT 1 FROM deliverables v WHERE v.deal_id = deal.id AND v.client_id = gone.client_id
        AND (v.stage <> 'awaiting_draft' OR v.draft_url IS NOT NULL OR v.live_url IS NOT NULL
          OR EXISTS (SELECT 1 FROM submissions s WHERE s.deliverable_id = v.id))
    ) THEN
      RAISE EXCEPTION '% already has videos in progress on this deal, so it cannot be removed', gone.name;
    END IF;
    DELETE FROM deliverables WHERE deal_id = deal.id AND client_id = gone.client_id;
    DELETE FROM deal_allocations WHERE deal_id = deal.id AND client_id = gone.client_id;
  END LOOP;

  -- The allocation_videos trigger creates the videos and keeps their cost in step.
  INSERT INTO deal_allocations(deal_id, client_id, video_count, amount)
  SELECT deal.id, (value->>'client_id')::uuid, (value->>'video_count')::numeric::int, (value->>'amount')::numeric
  FROM jsonb_array_elements(p_allocations)
  ON CONFLICT (deal_id, client_id) DO UPDATE SET video_count = excluded.video_count, amount = excluded.amount;

  DELETE FROM deal_bonus_tiers WHERE deal_id = deal.id;
  INSERT INTO deal_bonus_tiers(deal_id, min_views, amount)
  SELECT deal.id, (value->>'min_views')::numeric::bigint, (value->>'amount')::numeric
  FROM jsonb_array_elements(coalesce(p_tiers, '[]'));

  RETURN deal.id;
END;
$$;
REVOKE ALL ON FUNCTION public.save_deal(uuid, text, text, numeric, text, text, boolean, jsonb, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_deal(uuid, text, text, numeric, text, text, boolean, jsonb, jsonb) TO authenticated, service_role;
