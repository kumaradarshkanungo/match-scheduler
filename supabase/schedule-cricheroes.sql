-- Maidan — schedule the CricHeroes auto-sync (run ONCE in the SQL Editor).
-- ---------------------------------------------------------------------------
-- This makes Supabase call the `sync-cricheroes` Edge Function every night so
-- your fixtures stay up to date with zero manual work.
--
-- BEFORE RUNNING, replace the two placeholders below:
--   <PROJECT_REF>        e.g. weecwfhghfwtepivgzyx
--   <SERVICE_ROLE_KEY>   Project Settings → API Keys → service_role (secret!)
--
-- The service_role key is a SECRET. This job runs server-side only; the key is
-- never exposed to the browser. (For extra safety you can store it in Supabase
-- Vault and read it with vault.decrypted_secrets instead of inlining it.)

-- 1. Enable the scheduler + HTTP client extensions.
create extension if not exists pg_cron with schema cron;
create extension if not exists pg_net with schema extensions;

-- 2. (Re)create the nightly job. Cron is in UTC — 20:30 UTC ≈ 02:00 IST.
select cron.unschedule('maidan-cricheroes-sync')
where exists (select 1 from cron.job where jobname = 'maidan-cricheroes-sync');

select cron.schedule(
  'maidan-cricheroes-sync',
  '30 20 * * *',
  $$
  select net.http_post(
    url     := 'https://<PROJECT_REF>.supabase.co/functions/v1/sync-cricheroes',
    headers := jsonb_build_object(
      'Content-Type',  'application/json',
      'Authorization', 'Bearer <SERVICE_ROLE_KEY>'
    ),
    body    := jsonb_build_object('scheduled', true)
  );
  $$
);

-- Handy checks:
--   select * from cron.job;                                  -- see the schedule
--   select * from cron.job_run_details order by start_time desc limit 5;  -- run history
--   select cron.unschedule('maidan-cricheroes-sync');        -- stop auto-sync
