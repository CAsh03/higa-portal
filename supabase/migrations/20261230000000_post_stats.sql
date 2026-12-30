-- Automatic post stats. Kept out of public.deliverables because creator_portal() returns that whole row to creators.
CREATE TABLE public.post_stats (
  deliverable_id uuid PRIMARY KEY REFERENCES public.deliverables(id) ON DELETE CASCADE,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'ok', 'review', 'kept', 'error', 'unavailable')),
  missing text[] NOT NULL DEFAULT '{}',
  message text,
  failures integer NOT NULL DEFAULT 0,
  accepted_author text,
  held jsonb,
  held_at timestamptz,
  last_checked_at timestamptz,
  last_success_at timestamptz,
  next_check_at timestamptz DEFAULT now(),
  claimed_at timestamptz
);
CREATE INDEX post_stats_next_check_idx ON public.post_stats (next_check_at);

CREATE TABLE public.post_stat_snapshots (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deliverable_id uuid NOT NULL REFERENCES public.deliverables(id) ON DELETE CASCADE,
  url text NOT NULL,
  author text,
  views bigint, likes bigint, comments bigint, shares bigint, saves bigint,
  held boolean NOT NULL DEFAULT false,
  fetched_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX post_stat_snapshots_idx ON public.post_stat_snapshots (deliverable_id, fetched_at DESC);

ALTER TABLE public.post_stats ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_stat_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.post_stats, public.post_stat_snapshots FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.post_stats, public.post_stat_snapshots TO authenticated;
GRANT ALL ON public.post_stats, public.post_stat_snapshots TO service_role;
CREATE POLICY post_stats_team_read ON public.post_stats FOR SELECT TO authenticated USING ((select public.is_team(false)));
CREATE POLICY post_stat_snapshots_team_read ON public.post_stat_snapshots FOR SELECT TO authenticated USING ((select public.is_team(false)));

-- '@Name', 'name' and 'https://www.tiktok.com/@name?x=1' all become 'name'.
CREATE FUNCTION public.normalize_handle(p text) RETURNS text LANGUAGE sql IMMUTABLE SET search_path = public AS $$
  SELECT nullif(regexp_replace(regexp_replace(lower(trim(coalesce(p, ''))), '^(https?://)?([a-z0-9-]+\.)*(tiktok|instagram)\.com/', ''), '^@|[/?].*$', '', 'g'), '');
$$;

-- Start tracking whenever a video goes live or its live link changes.
CREATE FUNCTION public.track_live_post() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.stage = 'live' AND NEW.live_url IS NOT NULL
     AND (TG_OP = 'INSERT' OR OLD.stage IS DISTINCT FROM NEW.stage OR OLD.live_url IS DISTINCT FROM NEW.live_url) THEN
    INSERT INTO post_stats (deliverable_id) VALUES (NEW.id)
    ON CONFLICT (deliverable_id) DO UPDATE SET status = 'pending', missing = '{}', message = NULL, failures = 0,
      accepted_author = NULL, held = NULL, held_at = NULL, last_checked_at = NULL, last_success_at = NULL,
      next_check_at = now(), claimed_at = NULL;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER deliverables_track_live_post AFTER INSERT OR UPDATE OF stage, live_url ON public.deliverables
  FOR EACH ROW EXECUTE FUNCTION public.track_live_post();

INSERT INTO public.post_stats (deliverable_id)
  SELECT id FROM public.deliverables WHERE stage = 'live' AND live_url IS NOT NULL ON CONFLICT DO NOTHING;

-- Hands out posts to check. The claim stops two runs paying for the same post.
CREATE FUNCTION public.claim_post_stats(p_limit integer DEFAULT 20, p_deliverable_id uuid DEFAULT NULL)
RETURNS TABLE (deliverable_id uuid, platform text, url text) LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  WITH due AS (
    SELECT s.deliverable_id AS id, v.platform, v.live_url
    FROM post_stats s JOIN deliverables v ON v.id = s.deliverable_id JOIN deals d ON d.id = v.deal_id
    WHERE v.stage = 'live' AND v.live_url IS NOT NULL AND NOT d.is_lost AND d.stage <> 'Cancelled'
      AND (s.claimed_at IS NULL OR s.claimed_at < now() - interval '10 minutes')
      AND CASE WHEN p_deliverable_id IS NULL THEN s.next_check_at <= now()
          ELSE s.deliverable_id = p_deliverable_id AND (s.last_checked_at IS NULL OR s.last_checked_at < now() - interval '5 minutes') END
    ORDER BY s.next_check_at
    LIMIT least(greatest(p_limit, 1), 100)
    FOR UPDATE OF s SKIP LOCKED
  )
  UPDATE post_stats s SET claimed_at = now() FROM due WHERE s.deliverable_id = due.id
  RETURNING s.deliverable_id, due.platform, due.live_url;
$$;

-- Missing (NULL) numbers never overwrite stored ones.
CREATE FUNCTION public.apply_post_stats(p_deliverable_id uuid, p_stats jsonb) RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE deliverables SET
    views = coalesce((p_stats->>'views')::bigint, views), likes = coalesce((p_stats->>'likes')::bigint, likes),
    comments = coalesce((p_stats->>'comments')::bigint, comments), shares = coalesce((p_stats->>'shares')::bigint, shares),
    saves = coalesce((p_stats->>'saves')::bigint, saves)
  WHERE id = p_deliverable_id;
$$;

-- Views decide creator bonuses, so suspicious readings are held for a person instead of being applied.
CREATE FUNCTION public.record_post_stats(p_deliverable_id uuid, p_url text, p_author text, p_stats jsonb)
RETURNS text LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v deliverables; s post_stats; handle text; author text := normalize_handle(p_author);
  new_views bigint := (p_stats->>'views')::bigint; reason text; gaps text[]; next_at timestamptz;
BEGIN
  SELECT * INTO v FROM deliverables WHERE id = p_deliverable_id FOR UPDATE;
  SELECT * INTO s FROM post_stats WHERE deliverable_id = p_deliverable_id FOR UPDATE;
  IF v.id IS NULL OR s.deliverable_id IS NULL OR v.stage <> 'live' OR v.live_url IS DISTINCT FROM p_url THEN RETURN 'stale'; END IF;
  SELECT normalize_handle(CASE v.platform WHEN 'tiktok' THEN c.tiktok ELSE c.instagram END) INTO handle
    FROM deals d JOIN creators c ON c.id = d.creator_id WHERE d.id = v.deal_id;
  SELECT coalesce(array_agg(k), '{}') INTO gaps FROM unnest(ARRAY['views','likes','comments','shares','saves']) k WHERE p_stats->>k IS NULL;

  IF author IS NULL THEN reason := 'Could not confirm who posted this.';
  ELSIF author IS DISTINCT FROM s.accepted_author AND handle IS NULL THEN reason := format('Posted by @%s, but this creator has no handle saved.', author);
  ELSIF author IS DISTINCT FROM s.accepted_author AND author <> handle THEN reason := format('Posted by @%s, not @%s.', author, handle);
  ELSIF new_views < v.views * 0.9 THEN reason := format('Views dropped from %s to %s.', v.views, new_views);
  ELSIF s.last_success_at IS NOT NULL AND new_views > v.views * 5 AND new_views - v.views >= 10000 THEN reason := format('Views jumped from %s to %s.', v.views, new_views);
  END IF;

  INSERT INTO post_stat_snapshots (deliverable_id, url, author, views, likes, comments, shares, saves, held)
  VALUES (v.id, p_url, author, new_views, (p_stats->>'likes')::bigint, (p_stats->>'comments')::bigint,
    (p_stats->>'shares')::bigint, (p_stats->>'saves')::bigint, reason IS NOT NULL);
  -- Daily for the first 30 days, then weekly.
  next_at := now() + CASE WHEN v.live_at < current_date - 30 THEN interval '7 days' ELSE interval '1 day' END;

  IF reason IS NULL THEN
    PERFORM apply_post_stats(v.id, p_stats);
    UPDATE post_stats SET status = 'ok', missing = gaps, message = NULL, failures = 0, held = NULL, held_at = NULL,
      last_checked_at = now(), last_success_at = now(), next_check_at = next_at, claimed_at = NULL WHERE deliverable_id = v.id;
    RETURN 'ok';
  END IF;
  UPDATE post_stats SET status = 'review', message = reason, failures = 0, held = p_stats || jsonb_build_object('author', author, 'missing', to_jsonb(gaps)),
    held_at = now(), last_checked_at = now(), next_check_at = next_at, claimed_at = NULL WHERE deliverable_id = v.id;
  RETURN 'review';
END $$;

-- p_kind: retry (temporary), not_found, bad_link (needs a new link), service (key or credits; not the post's fault).
CREATE FUNCTION public.record_post_stats_failure(p_deliverable_id uuid, p_url text, p_kind text, p_message text)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s post_stats; n integer; gone boolean;
BEGIN
  IF p_kind NOT IN ('retry', 'not_found', 'bad_link', 'service') THEN RAISE EXCEPTION 'Unknown failure kind'; END IF;
  PERFORM 1 FROM deliverables WHERE id = p_deliverable_id AND live_url = p_url FOR UPDATE;
  IF NOT FOUND THEN RETURN; END IF;
  SELECT * INTO s FROM post_stats WHERE deliverable_id = p_deliverable_id FOR UPDATE;
  n := s.failures + CASE WHEN p_kind = 'service' THEN 0 ELSE 1 END;
  gone := p_kind = 'not_found' AND n >= 3;
  UPDATE post_stats SET
    status = CASE WHEN s.status = 'review' THEN 'review' WHEN gone THEN 'unavailable' ELSE 'error' END,
    message = CASE WHEN s.status = 'review' THEN s.message ELSE p_message END,
    failures = n, claimed_at = NULL,
    last_checked_at = CASE WHEN p_kind = 'service' THEN s.last_checked_at ELSE now() END,
    next_check_at = CASE WHEN p_kind = 'bad_link' THEN NULL WHEN p_kind = 'service' THEN now() + interval '1 hour'
      WHEN gone THEN now() + interval '7 days' ELSE now() + least(interval '1 day', interval '1 hour' * power(2, least(n, 10))) END
  WHERE deliverable_id = p_deliverable_id;
END $$;

-- p_held_at must match what the reviewer saw, so a newer reading cannot be accepted by mistake.
CREATE FUNCTION public.resolve_post_stats(p_deliverable_id uuid, p_accept boolean, p_held_at timestamptz)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE s post_stats;
BEGIN
  IF NOT is_team(true) THEN RAISE EXCEPTION 'Write access required'; END IF;
  PERFORM 1 FROM deliverables WHERE id = p_deliverable_id FOR UPDATE;
  SELECT * INTO s FROM post_stats WHERE deliverable_id = p_deliverable_id FOR UPDATE;
  IF s.status IS DISTINCT FROM 'review' OR s.held_at IS DISTINCT FROM p_held_at THEN RAISE EXCEPTION 'These numbers have changed. Refresh and review again.'; END IF;
  IF p_accept THEN
    PERFORM apply_post_stats(p_deliverable_id, s.held);
    UPDATE post_stats SET status = 'ok', message = NULL, accepted_author = s.held->>'author', last_success_at = s.held_at,
      missing = ARRAY(SELECT jsonb_array_elements_text(s.held->'missing')), held = NULL, held_at = NULL WHERE deliverable_id = p_deliverable_id;
  ELSE
    UPDATE post_stats SET status = 'kept', message = 'New numbers rejected. Will check again.', held = NULL, held_at = NULL WHERE deliverable_id = p_deliverable_id;
  END IF;
  INSERT INTO portal_activity (actor_id, kind, target_id)
  VALUES (auth.uid(), CASE WHEN p_accept THEN 'post_stats_accepted' ELSE 'post_stats_rejected' END, p_deliverable_id);
END $$;

REVOKE ALL ON FUNCTION public.normalize_handle(text), public.track_live_post(), public.claim_post_stats(integer, uuid),
  public.apply_post_stats(uuid, jsonb), public.record_post_stats(uuid, text, text, jsonb),
  public.record_post_stats_failure(uuid, text, text, text), public.resolve_post_stats(uuid, boolean, timestamptz) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.claim_post_stats(integer, uuid), public.record_post_stats(uuid, text, text, jsonb),
  public.record_post_stats_failure(uuid, text, text, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.resolve_post_stats(uuid, boolean, timestamptz) TO authenticated;
