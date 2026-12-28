-- Hourly streak reminder. Run AFTER supabase-together.sql and after deploying the "remind" Edge Function.
-- Needs the pg_cron and pg_net extensions (Database -> Extensions).
-- If you use your own Supabase project, change the address below to your Project URL.
select cron.schedule('lovebooth-remind', '0 * * * *', $job$
  select net.http_post(
    url := 'https://uitttmylxznpzztiaqon.supabase.co/functions/v1/remind',
    headers := jsonb_build_object('Content-Type','application/json',
      'x-cron-secret', (select cron_secret from public.lb_push_config)),
    body := '{}'::jsonb,
    timeout_milliseconds := 60000 -- the function sleeps between runs and can take over 5 seconds (the default limit) to wake
  );
$job$);
-- To stop it later:  select cron.unschedule('lovebooth-remind');
