-- Monthly base salary only. Weekly and Sunday trigger paths return unchanged.
create function private.monthly_salary_source(p_worker uuid,p_start date,p_end date,p_rule uuid) returns text
language sql stable security definer set search_path='' as $$
 select md5(jsonb_build_object('worker',p_worker,'from',p_start,'to',p_end,
 'profile',(select to_jsonb(p) from public.worker_payroll_profile p where worker_id=p_worker),
 'compensation',(select to_jsonb(c) from public.worker_payroll_compensation c where worker_id=p_worker and payment_type='monthly' and effective_from<=(now() at time zone 'Africa/Kinshasa')::date and(effective_to is null or effective_to>=(now() at time zone 'Africa/Kinshasa')::date) order by effective_from desc limit 1),
 'rule',(select to_jsonb(r) from public.payroll_rule_set r where id=p_rule),
 'attendance',(select coalesce(jsonb_agg(to_jsonb(a) order by attendance_date),'[]') from public.attendance a where worker_id=p_worker and attendance_date between p_start and p_end and extract(isodow from attendance_date)<>7),
 'outside',(select coalesce(jsonb_agg(jsonb_build_array(m.id,m.work_date,m.updated_at) order by m.id),'[]') from public.outside_work_movements m where status='final' and work_date between p_start and p_end and extract(isodow from work_date)<>7 and (foreman_worker_id=p_worker or exists(select 1 from public.outside_work_movement_workers mw where mw.movement_id=m.id and mw.worker_id=p_worker))))::text);
$$;
revoke all on function private.monthly_salary_source(uuid,date,date,uuid) from public,anon,authenticated;
create function public.admin_get_monthly_salary_sources(p_rule uuid,p_periods jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare e jsonb;result jsonb:='{}';
begin
 if auth.uid() is null or not public.is_admin() or not exists(select 1 from public.admins where id=auth.uid() and is_active) then raise exception 'Active admin required' using errcode='42501';end if;
 if jsonb_typeof(p_periods)<>'array' or jsonb_array_length(p_periods) not between 1 and 500 then raise exception 'Invalid salary periods';end if;
 for e in select value from jsonb_array_elements(p_periods) loop
  if (e->>'end')::date<(e->>'start')::date or (e->>'end')::date>(e->>'start')::date+31 then raise exception 'Invalid salary period';end if;
  result:=result||jsonb_build_object(e->>'worker_id',private.monthly_salary_source((e->>'worker_id')::uuid,(e->>'start')::date,(e->>'end')::date,p_rule));
 end loop;
 return result;
end $$;
revoke all on function public.admin_get_monthly_salary_sources(uuid,jsonb) from public,anon,authenticated;
grant execute on function public.admin_get_monthly_salary_sources(uuid,jsonb) to authenticated;
create unique index monthly_salary_run_due_currency on public.payroll_run(scheduled_payment_date,currency_code) where payment_type='monthly';

create function private.assert_monthly_salary_line(l public.payroll_line,p_check_source boolean default true) returns void
language plpgsql security definer set search_path='' as $$
declare pr public.payroll_run;c public.worker_payroll_compensation;r public.payroll_rule_set;daily numeric;expected numeric;due date;day_of_month integer;
begin
 select * into pr from public.payroll_run where id=l.payroll_run_id;
 if pr.payment_type<>'monthly' then return;end if;
 if l.payment_type_snapshot<>'monthly' or l.calculation_snapshot->>'monthly_salary_mode' is distinct from 'monthly_base_salary_v1' then raise exception 'Use the monthly base salary workflow';end if;
 if not exists(select 1 from public.worker_payroll_profile where worker_id=l.worker_id and payment_type='monthly') then raise exception 'Worker is not monthly-paid';end if;
 select * into c from public.worker_payroll_compensation where id=(l.compensation_snapshot->>'id')::uuid and worker_id=l.worker_id and payment_type='monthly';
 select * into r from public.payroll_rule_set where id=pr.rule_set_id;
 if c.id is null or c.monthly_payroll_cycle_start_date is null or c.monthly_salary is null or r.monthly_working_day_divisor is null or r.monthly_working_day_divisor<=0 then raise exception 'Monthly salary, anchor and divisor must be configured';end if;
 if c.id is distinct from (select id from public.worker_payroll_compensation where worker_id=l.worker_id and payment_type='monthly' and effective_from<=(now() at time zone 'Africa/Kinshasa')::date and(effective_to is null or effective_to>=(now() at time zone 'Africa/Kinshasa')::date) order by effective_from desc limit 1) then raise exception 'Monthly compensation changed; refresh Draft';end if;
 day_of_month:=extract(day from c.monthly_payroll_cycle_start_date)::integer;
 due:=(date_trunc('month',l.attendance_period_start)+interval '1 month')::date;
 due:=due+least(day_of_month,extract(day from (due+interval '1 month -1 day'))::integer)-1;
 if l.attendance_period_end<>due-1 or l.payment_due_date<>due or pr.scheduled_payment_date<>due
  or extract(day from l.attendance_period_start)<>least(day_of_month,extract(day from(date_trunc('month',l.attendance_period_start)+interval '1 month -1 day'))::integer) then raise exception 'Monthly period must use the configured anchor';end if;
 if l.currency_code_snapshot<>c.currency_code or (l.compensation_snapshot->>'monthly_salary')::numeric is distinct from c.monthly_salary then raise exception 'Monthly compensation changed';end if;
 if l.transport_amount<>0 or l.overtime_amount<>0 or l.overtime_hours<>0 or l.holiday_amount<>0 or l.bonus_amount<>0 or l.deduction_amount<>0 or l.advance_amount<>0 or l.manual_adjustment_amount<>0
  or coalesce((l.calculation_snapshot->>'extra_day_amount')::numeric,0)<>0 or coalesce((l.calculation_snapshot->>'sunday_carry_amount')::numeric,0)<>0
  or coalesce((l.calculation_snapshot->>'recovery_amount')::numeric,0)<>0
  or coalesce(l.attendance_summary_snapshot->'extra_day_premiums','[]')<>'[]'::jsonb
  or coalesce(l.attendance_summary_snapshot->'sunday_payments','[]')<>'[]'::jsonb then raise exception 'Weekly/Sunday components are forbidden in monthly salary';end if;
 daily:=round(c.monthly_salary/r.monthly_working_day_divisor,2);
 expected:=round(c.monthly_salary-round(l.absent_days*daily,2)-round(l.half_days*daily*(1-coalesce(r.half_day_multiplier,0.5)),2),2);
 if (l.calculation_snapshot->>'daily_value')::numeric is distinct from daily or l.base_amount<>expected or l.final_amount<>expected or l.final_amount<0 or l.final_amount>c.monthly_salary or l.absent_days<0 or l.half_days<0 or l.present_days<0 then raise exception 'Monthly salary calculation does not reconcile';end if;
 if p_check_source and l.calculation_snapshot->>'monthly_salary_source' is distinct from private.monthly_salary_source(l.worker_id,l.attendance_period_start,l.attendance_period_end,pr.rule_set_id) then raise exception 'Monthly salary evidence changed; reload and refresh Draft' using errcode='40001';end if;
end $$;
revoke all on function private.assert_monthly_salary_line(public.payroll_line,boolean) from public,anon,authenticated;
create function private.guard_monthly_salary() returns trigger language plpgsql security definer set search_path='' as $$
declare pr public.payroll_run;l public.payroll_line;
begin
 if tg_table_name='payroll_line' then
  select * into pr from public.payroll_run where id=new.payroll_run_id for update;
  if pr.payment_type<>'monthly' then return new;end if;
  if pr.status<>'draft' then raise exception 'Monthly salary content may only change in Draft';end if;
  perform pg_advisory_xact_lock(hashtextextended('monthly_salary:'||new.worker_id::text,0));
  if exists(select 1 from public.payroll_line other join public.payroll_run other_run on other_run.id=other.payroll_run_id where other.worker_id=new.worker_id and other.id<>new.id and other_run.payment_type='monthly' and other.attendance_period_start<=new.attendance_period_end and other.attendance_period_end>=new.attendance_period_start) then raise exception 'Overlapping monthly salary already exists';end if;
  perform private.assert_monthly_salary_line(new);
 else
  if new.payment_type<>'monthly' or new.status not in('reviewed','finalized') then return new;end if;
  if not exists(select 1 from public.payroll_line where payroll_run_id=new.id) then raise exception 'Monthly salary run is empty';end if;
  for l in select * from public.payroll_line where payroll_run_id=new.id order by worker_id loop
   if l.attendance_period_end>=(now() at time zone 'Africa/Kinshasa')::date or coalesce((l.attendance_summary_snapshot->>'unresolved_days')::integer,0)>0 then raise exception 'Monthly period is open or attendance requires review';end if;
   perform private.assert_monthly_salary_line(l);
  end loop;
 end if;
 return new;
end $$;
revoke all on function private.guard_monthly_salary() from public,anon,authenticated;
create trigger monthly_salary_line before insert or update on public.payroll_line for each row execute function private.guard_monthly_salary();
create trigger monthly_salary_status before update of status on public.payroll_run for each row execute function private.guard_monthly_salary();
