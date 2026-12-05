create table private.weekly_net_correction(
 worker_id uuid not null references public.workers(id),week_start date not null,
 amount numeric(18,2) not null default 0,currency_code text not null,
 reason text not null,version integer not null default 1,
 actor uuid not null references public.admins(id),created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),history jsonb not null default '[]',
 primary key(worker_id,week_start),check(extract(isodow from week_start)=1)
);
alter table private.weekly_net_correction enable row level security;
revoke all on private.weekly_net_correction from public,anon,authenticated;
create function public.admin_get_weekly_net_corrections(p_week date) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 perform private.extra_day_require_admin();
 if p_week is null or extract(isodow from p_week)<>1 then raise exception 'Select a payroll Monday';end if;
 return coalesce((select jsonb_agg(to_jsonb(c)) from private.weekly_net_correction c where week_start=p_week),'[]');
end $$;
create function public.admin_set_weekly_net_correction(p_line uuid,p_amount numeric,p_reason text,p_version integer,p_expected_net numeric)
returns jsonb language plpgsql security definer set search_path='' as $$
declare l public.payroll_line;r public.payroll_run;old private.weekly_net_correction;net numeric;entry jsonb;answer jsonb;
begin
 perform private.extra_day_require_admin();
 if p_amount is null or p_amount::text in ('NaN','Infinity','-Infinity') or abs(p_amount)>1000000000 or p_amount<>round(p_amount,2)
  or nullif(btrim(p_reason),'') is null then raise exception 'Valid amount and reason required';end if;
 select * into l from public.payroll_line where id=p_line;
 if not found then raise exception 'Save weekly payroll Draft first';end if;
 select * into r from public.payroll_run where id=l.payroll_run_id for update;
 select * into l from public.payroll_line where id=p_line for update;
 if r.payment_type<>'weekly' or r.status<>'draft' or r.weekly_period_start is null then raise exception 'Weekly payroll is locked or not weekly';end if;
 if l.final_amount is distinct from p_expected_net then raise exception 'Payroll changed; reload';end if;
 select * into old from private.weekly_net_correction where worker_id=l.worker_id and week_start=r.weekly_period_start for update;
 if coalesce(old.version,0)<>p_version then raise exception 'Correction changed; reload';end if;
 if old.currency_code is not null and old.currency_code<>l.currency_code_snapshot then raise exception 'Currency changed; review correction';end if;
 net:=l.final_amount-coalesce((l.calculation_snapshot->>'weekly_net_correction_amount')::numeric,0)+p_amount;
 if net<0 then raise exception 'Final net cannot be negative';end if;
 entry:=jsonb_build_object('worker_id',l.worker_id,'week_start',r.weekly_period_start,
  'amount',abs(p_amount),'direction',case when p_amount<0 then 'deduction' when p_amount>0 then 'addition' else 'cancel' end,
  'previous',to_jsonb(old)-'history','resulting_net',net,'canonical_net',net-p_amount,
  'reason',btrim(p_reason),'actor',auth.uid(),'timestamp',now(),'payroll_line_id',p_line);
 insert into private.weekly_net_correction(worker_id,week_start,amount,currency_code,reason,version,actor,history)
 values(l.worker_id,r.weekly_period_start,p_amount,l.currency_code_snapshot,btrim(p_reason),coalesce(old.version,0)+1,auth.uid(),coalesce(old.history,'[]')||jsonb_build_array(entry))
 on conflict(worker_id,week_start) do update set amount=excluded.amount,currency_code=excluded.currency_code,reason=excluded.reason,
 version=excluded.version,actor=excluded.actor,updated_at=now(),history=excluded.history
 returning to_jsonb(weekly_net_correction) into answer;
 return answer;
end $$;
revoke all on function public.admin_get_weekly_net_corrections(date),public.admin_set_weekly_net_correction(uuid,numeric,text,integer,numeric) from public,anon,authenticated;
grant execute on function public.admin_get_weekly_net_corrections(date),public.admin_set_weekly_net_correction(uuid,numeric,text,integer,numeric) to authenticated;
notify pgrst,'reload schema';
