-- Administrative decisions only. Deployment does not restore any salary.
create table private.monthly_salary_recovery_review(
 worker_id uuid primary key references public.workers(id),
 decision text not null check(decision in ('restored','rejected','deferred')),
 actor uuid not null references public.admins(id),decided_at timestamptz not null default now(),
 version integer not null default 1,new_term_id uuid references public.worker_payroll_compensation(id),
 snapshot jsonb not null,history jsonb not null default '[]'::jsonb
);
alter table private.monthly_salary_recovery_review enable row level security;
revoke all on private.monthly_salary_recovery_review from public,anon,authenticated;

create function private.monthly_salary_recovery_candidate(p_worker uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare first_zero public.worker_payroll_compensation; prior public.worker_payroll_compensation; current_term public.worker_payroll_compensation;
 profile public.worker_payroll_profile; body jsonb; today date:=(now() at time zone 'Africa/Kinshasa')::date; effective date; lock_end date;reason text;
begin
 select * into first_zero from public.worker_payroll_compensation where worker_id=p_worker and payment_type='monthly' and monthly_salary=0 order by effective_from,created_at,id limit 1;
 if first_zero.id is null then return null;end if;
 select * into prior from public.worker_payroll_compensation where worker_id=p_worker and payment_type='monthly' and monthly_salary>0
  and (effective_from,created_at,id)<(first_zero.effective_from,first_zero.created_at,first_zero.id) order by effective_from desc,created_at desc,id desc limit 1;
 select * into current_term from public.worker_payroll_compensation where worker_id=p_worker and payment_type='monthly' and effective_from<=today
  and(effective_to is null or effective_to>=today) order by effective_from desc,created_at desc,id desc limit 1;
 select * into profile from public.worker_payroll_profile where worker_id=p_worker;
 select max(l.attendance_period_end) into lock_end from public.payroll_line l join public.payroll_run r on r.id=l.payroll_run_id
  where l.worker_id=p_worker and r.payment_type='monthly' and r.status in ('reviewed','finalized','paid');
 effective:=greatest(today,coalesce(lock_end+1,today));
 if exists(select 1 from public.worker_payroll_compensation where worker_id=p_worker and effective_from=effective) then effective:=effective+1;end if;
 if profile.payment_type is distinct from 'monthly' then reason:='Worker is no longer monthly';
 elsif prior.id is null then reason:='No prior positive monthly salary; manual investigation required';
 elsif current_term.id is null or current_term.monthly_salary is distinct from 0::numeric then reason:='Current monthly salary is missing or already nonzero; no automatic replacement';
 elsif profile.monthly_salary>0 then reason:='Profile already has a positive salary; review mismatch';
 elsif current_term.currency_code is distinct from prior.currency_code then reason:='Currency changed; manual investigation required';
 elsif nullif(btrim(prior.currency_code),'') is null then reason:='Prior salary currency missing';
 elsif exists(select 1 from public.worker_payroll_compensation where worker_id=p_worker and effective_from>today) then reason:='Future compensation already scheduled; review separately';
 end if;
 body:=jsonb_build_object('worker_id',p_worker,'worker',(select to_jsonb(w)||jsonb_build_object('team_name',t.name) from public.workers w left join public.teams t on t.id=w.team_id where w.id=p_worker),
  'classification',case when prior.id is null then 'undetermined' else 'likely' end,'first_zero_date',first_zero.effective_from,'first_zero_term',to_jsonb(first_zero),
  'zero_terms',(select count(*) from public.worker_payroll_compensation where worker_id=p_worker and payment_type='monthly' and monthly_salary=0),
  'current_term',to_jsonb(current_term),'prior_term',to_jsonb(prior),'profile',to_jsonb(profile),'suggested_salary',prior.monthly_salary,
  'effective_date',effective,'locked_through',lock_end,'can_restore',reason is null,'block_reason',reason,
  'all_terms',(select jsonb_agg(to_jsonb(c) order by effective_from,created_at,id) from public.worker_payroll_compensation c where worker_id=p_worker));
 return body||jsonb_build_object('fingerprint',md5(body::text));
end $$;
revoke all on function private.monthly_salary_recovery_candidate(uuid) from public,anon,authenticated;

create function public.admin_get_monthly_salary_recovery() returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform private.extra_day_require_admin();
 return coalesce((select jsonb_agg(c.value||jsonb_build_object('review',to_jsonb(r)) order by c.value->'worker'->>'full_name')
 from(select distinct worker_id from public.worker_payroll_compensation where payment_type='monthly' and monthly_salary=0) a
 cross join lateral(select private.monthly_salary_recovery_candidate(a.worker_id) value)c
 left join private.monthly_salary_recovery_review r on r.worker_id=a.worker_id),'[]');
end $$;

create function public.admin_decide_monthly_salary_recovery(p_worker uuid,p_decision text,p_fingerprint text,p_version integer,p_restore_cycle boolean default false,p_confirm boolean default false)
returns jsonb language plpgsql security definer set search_path='' as $$
declare c jsonb;old private.monthly_salary_recovery_review;term public.worker_payroll_compensation;prior public.worker_payroll_compensation;
 created uuid;entry jsonb;effective date;today date:=(now() at time zone 'Africa/Kinshasa')::date;
begin
 perform private.extra_day_require_admin();
 if p_decision is null or p_decision not in ('restored','rejected','deferred') then raise exception 'Invalid recovery decision';end if;
 lock table public.payroll_run in share mode;
 lock table public.worker_payroll_profile,public.worker_payroll_compensation in share row exclusive mode;
 perform pg_advisory_xact_lock(hashtextextended('monthly_salary_recovery:'||p_worker::text,0));
 select * into old from private.monthly_salary_recovery_review where worker_id=p_worker for update;
 if coalesce(old.version,0) is distinct from p_version then raise exception 'Review changed; reload';end if;
 if old.decision='restored' then raise exception 'Recovery already recorded; no duplicate restoration';end if;
 c:=private.monthly_salary_recovery_candidate(p_worker);
 if c is null or c->>'fingerprint' is distinct from p_fingerprint then raise exception 'Compensation or payroll locks changed; reload';end if;
 if p_decision='restored' then
  if p_confirm is distinct from true or not (c->>'can_restore')::boolean then raise exception 'Explicit confirmation and valid recovery candidate required';end if;
  term:=jsonb_populate_record(null::public.worker_payroll_compensation,c->'current_term');
  prior:=jsonb_populate_record(null::public.worker_payroll_compensation,c->'prior_term');effective:=(c->>'effective_date')::date;
  if effective<today then raise exception 'Historical recovery is not supported here';end if;
  if p_restore_cycle and prior.monthly_payroll_cycle_start_date is null then raise exception 'No prior cycle to restore';end if;
  insert into public.worker_payroll_compensation(worker_id,payment_type,effective_from,currency_code,daily_rate,daily_transport_allowance,
   overtime_rate_per_hour,overtime_start_time,monthly_salary,monthly_payroll_cycle_start_date)
  values(p_worker,'monthly',effective,term.currency_code,term.daily_rate,term.daily_transport_allowance,term.overtime_rate_per_hour,
   term.overtime_start_time,prior.monthly_salary,case when p_restore_cycle then prior.monthly_payroll_cycle_start_date else term.monthly_payroll_cycle_start_date end)
  returning id into created;
  if effective=today then update public.worker_payroll_profile set monthly_salary=prior.monthly_salary where worker_id=p_worker and payment_type='monthly';end if;
 end if;
 entry:=jsonb_build_object('worker_id',p_worker,'decision',p_decision,'actor',auth.uid(),'timestamp',now(),
  'reason','historical monthly-salary recovery','previous_zero_value',c->'current_term'->'monthly_salary',
  'restored_value',case when p_decision='restored' then c->'suggested_salary' else null end,
  'prior_term_reference',c->'prior_term'->'id','new_term_id',created,'effective_date',effective,'restore_cycle',p_restore_cycle,
  'previous_review',to_jsonb(old)-'history','candidate',c);
 insert into private.monthly_salary_recovery_review(worker_id,decision,actor,version,new_term_id,snapshot,history)
 values(p_worker,p_decision,auth.uid(),coalesce(old.version,0)+1,created,c,coalesce(old.history,'[]')||jsonb_build_array(entry))
 on conflict(worker_id) do update set decision=excluded.decision,actor=excluded.actor,decided_at=now(),version=excluded.version,
  new_term_id=excluded.new_term_id,snapshot=excluded.snapshot,history=excluded.history;
 return entry;
end $$;
revoke all on function public.admin_get_monthly_salary_recovery(),public.admin_decide_monthly_salary_recovery(uuid,text,text,integer,boolean,boolean) from public,anon,authenticated;
grant execute on function public.admin_get_monthly_salary_recovery(),public.admin_decide_monthly_salary_recovery(uuid,text,text,integer,boolean,boolean) to authenticated;
notify pgrst,'reload schema';
