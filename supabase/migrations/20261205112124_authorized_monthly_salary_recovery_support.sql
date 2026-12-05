-- Recovery remains explicit; deployment alone does not restore compensation.
do $patch$ declare def text; begin
 def:=pg_get_functiondef('public.admin_decide_monthly_salary_recovery(uuid,text,text,integer,boolean,boolean)'::regprocedure);
 def:=replace(def,'historical monthly-salary recovery','Historical monthly salary recovery after weekly-payroll zero persistence bug.');
 execute def;
 def:=pg_get_functiondef('private.extra_day_rule_source(jsonb,uuid,date)'::regprocedure);
 if position('if payment=''weekly'' then wage:=term.daily_rate;' in def)=0 then raise exception 'Unexpected full-day wage resolver';end if;
 def:=replace(def,'term public.worker_payroll_compensation;','term public.worker_payroll_compensation; recovered_term public.worker_payroll_compensation;');
 def:=replace(def,'if payment=''weekly'' then wage:=term.daily_rate;',
 'if payment=''monthly'' and term.monthly_salary=0 and not private.extra_day_locked(p_worker,p_date)
   and not exists(select 1 from public.extra_day_overtime_review where worker_id=p_worker and work_date=p_date and decision=''approved'') then
  select c.* into recovered_term
   from public.worker_payroll_compensation c join private.monthly_salary_recovery_review rr on rr.new_term_id=c.id and rr.worker_id=c.worker_id
   where c.worker_id=p_worker and rr.decision=''restored'' and c.payment_type=''monthly'' and c.monthly_salary>0
    and c.effective_from<=(now() at time zone ''Africa/Kinshasa'')::date
    and p_date>=(rr.snapshot->>''first_zero_date'')::date and p_date<=c.effective_from
    and term.monthly_salary=0
   limit 1;
  if found then term:=recovered_term;end if;
 end if;
 if payment=''weekly'' then wage:=term.daily_rate;');
 execute def;
end $patch$;
notify pgrst,'reload schema';
