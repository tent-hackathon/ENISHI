-- L3 — GEB
-- Input: Visit history with the discarded flag.
-- Output: A partial index on user ID and check-in time for recent visit lookups.
-- Pos: [L2](../L2.md) Place avatar aggregation.
-- Effects/Dependencies: Builds an index on existing and future non-discarded visits.
create index if not exists enishi_visits_user_checkin
  on public.enishi_visits (user_id, checked_in_at) where not discarded;
