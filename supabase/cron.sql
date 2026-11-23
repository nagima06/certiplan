-- (선택) 매일 KST 19:00 에 푸시 발송 함수 호출 — Supabase 대시보드 Database → Extensions 에서 pg_cron, pg_net 활성화 후 SQL Editor 에서 실행
-- <PROJECT-REF>, <CRON_SECRET> 을 실제 값으로 바꾸세요. (CRON_SECRET 은 Edge Function Secrets 에 저장한 값과 동일)
select cron.schedule(
  'certiplan-daily-push',
  '0 10 * * *',  -- UTC 10:00 = KST 19:00
  $$ select net.http_post(
       url := 'https://<PROJECT-REF>.supabase.co/functions/v1/send-push',
       headers := jsonb_build_object('Authorization', 'Bearer <CRON_SECRET>', 'Content-Type', 'application/json'),
       body := '{}'::jsonb
     ); $$
);
