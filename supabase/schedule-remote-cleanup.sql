-- Run AFTER the migration, Vercel Production deployment and environment setup.
-- Replace BOTH placeholders below privately in Supabase SQL Editor, never Git.
-- REMOTE_CLEANUP_SECRET must equal the server-only Vercel environment variable.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;

select vault.create_secret('https://YOUR-SITE.vercel.app/api/remote/cleanup', 'kokobooth_remote_cleanup_url');
select vault.create_secret('REPLACE_WITH_REMOTE_CLEANUP_SECRET', 'kokobooth_remote_cleanup_secret');

-- Idempotent schedule installation. Do not recreate Vault secrets on reruns:
-- update them in the Dashboard Vault page, then rerun only this DO block.
do $$
declare job record;
begin
  for job in select jobid from cron.job where jobname='kokobooth-remote-cleanup' loop perform cron.unschedule(job.jobid); end loop;
  perform cron.schedule('kokobooth-remote-cleanup','*/10 * * * *', $job$
    select net.http_post(
      url := (select decrypted_secret from vault.decrypted_secrets where name='kokobooth_remote_cleanup_url' limit 1),
      headers := jsonb_build_object('Content-Type','application/json','Authorization','Bearer ' || (select decrypted_secret from vault.decrypted_secrets where name='kokobooth_remote_cleanup_secret' limit 1)),
      body := '{}'::jsonb,
      timeout_milliseconds := 60000
    );
  $job$);
end $$;

-- Verify the job, THEN inspect HTTP delivery success in net._http_response.
select jobid, jobname, schedule, active from cron.job where jobname='kokobooth-remote-cleanup';
