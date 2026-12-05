-- Weekly live payroll uses currentTermFor in payrollSettingsApi. Reuse its
-- existing compensation rows only when an open full-day review has no dated term.
-- Never override a dated zero wage, monthly salary, locked or approved evidence.
do $patch$ declare def text; begin
 def:=pg_get_functiondef('private.extra_day_rule_source(jsonb,uuid,date)'::regprocedure);
 if position('if payment=''weekly'' then wage:=term.daily_rate;' in def)=0 then raise exception 'Unexpected wage resolver';end if;
 def:=replace(def,'if payment=''weekly'' then wage:=term.daily_rate;',
 'if term.id is null and payment=''weekly'' and not private.extra_day_locked(p_worker,p_date)
    and not exists(select 1 from public.extra_day_overtime_review where worker_id=p_worker and work_date=p_date and decision=''approved'') then
   select * into term from public.worker_payroll_compensation
    where worker_id=p_worker and payment_type=payment
     and effective_from<=(now() at time zone ''Africa/Kinshasa'')::date
     and (effective_to is null or effective_to>=(now() at time zone ''Africa/Kinshasa'')::date)
    order by effective_from desc,created_at desc limit 1;
 end if;
 if payment=''weekly'' then wage:=term.daily_rate;');
 execute def;
end $patch$;
-- Preserve pending state and record the old/new source rather than making a
-- wage-only correction appear as a new biometric-evidence conflict.
do $refresh$ declare r public.extra_day_overtime_review; src jsonb; begin
 for r in select er.* from public.extra_day_overtime_review er
  where er.decision='pending' and er.source_snapshot->'worker'->>'payment_type'='weekly'
   and er.source_snapshot->>'daily_wage' is null and not private.extra_day_locked(er.worker_id,er.work_date)
  order by er.worker_id,er.work_date for update loop
  perform pg_advisory_xact_lock(hashtextextended(r.worker_id::text||':'||r.work_date::text||':extra_day',0));
  src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
  if (src->>'daily_wage')::numeric>0 and src->>'configuration_error' is null
   and (r.source_snapshot-'fingerprint'-'daily_wage'-'proposed_premium'-'currency'-'configuration_error')
    =(src-'fingerprint'-'daily_wage'-'proposed_premium'-'currency'-'configuration_error') then
   update public.extra_day_overtime_review set source_snapshot=src,source_fingerprint=src->>'fingerprint',currency_code=src->>'currency',version=r.version+1,
    history=r.history||jsonb_build_array(jsonb_build_object('action','canonical_weekly_wage_resolution','at',now(),
      'source','payrollSettingsApi.currentTermFor','previous',r.source_snapshot,'new',src))
   where rule_id=r.rule_id and worker_id=r.worker_id and work_date=r.work_date;
  end if;
 end loop;
end $refresh$;
notify pgrst,'reload schema';
