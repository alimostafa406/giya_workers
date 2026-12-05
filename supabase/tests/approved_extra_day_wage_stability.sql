-- Read-only regression against the three approved production cases.
do $$ declare r record;src jsonb;changed jsonb;n integer:=0;begin
 for r in select x.* from public.extra_day_overtime_review x join public.workers w on w.id=x.worker_id
 where w.employee_code in ('412','408','141') and x.work_date='2026-12-03' loop
  n:=n+1;
  src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
  if r.decision<>'approved' or src->>'fingerprint'<>r.source_fingerprint
    or (src->>'daily_wage')::numeric<=0 then raise exception 'Approved wage unstable';end if;
  changed:=private.extra_day_source(r.rule_snapshot||'{"notes":"REGRESSION CHANGED RULE"}'::jsonb,r.worker_id,r.work_date);
  if changed->>'fingerprint'=r.source_fingerprint then raise exception 'Changed rule failed stale protection';end if;
 end loop;
 if n<>3 then raise exception 'Missing regression cases';end if;
end $$;
select 'PASS: three approved snapshots stable; changed rules remain stale; no writes' result;
