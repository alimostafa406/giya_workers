begin;
do $test$ declare r record;src jsonb;term public.worker_payroll_compensation;begin
 for r in select er.*,w.employee_code from public.extra_day_overtime_review er join public.workers w on w.id=er.worker_id
  where er.work_date='2026-12-03' and w.employee_code in ('412','408') loop
  select * into strict term from public.worker_payroll_compensation where worker_id=r.worker_id and payment_type='weekly'
   and effective_from<=(now() at time zone 'Africa/Kinshasa')::date and (effective_to is null or effective_to>=(now() at time zone 'Africa/Kinshasa')::date)
   order by effective_from desc,created_at desc limit 1;
  src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
  if (src->>'daily_wage')::numeric is distinct from term.daily_rate or src->>'currency' is distinct from term.currency_code then raise exception 'Current payroll wage mismatch';end if;
  if src->>'configuration_error' is not null or r.decision<>'pending' or r.approved_amount<>0 or src->>'fingerprint'<>r.source_fingerprint then raise exception 'Pending workflow changed';end if;
 end loop;
 -- A dated zero monthly term must never be replaced by an older positive salary.
 select private.extra_day_source(er.rule_snapshot,er.worker_id,er.work_date) into src from public.extra_day_overtime_review er join public.workers w on w.id=er.worker_id where w.employee_code='141' and er.work_date='2026-12-03';
 if (src->>'daily_wage')::numeric<>0 then raise exception 'Monthly zero wage was replaced';end if;
end $test$;
rollback;
select 'PASS: current weekly term parity, pending unchanged, monthly dated zero preserved' result;
