-- Forward recovery of a cash overpayment attested by the business administrator.
-- No historical payroll run is fabricated; Sunday records are not updated.
create table public.payroll_overpayment_recovery (
 id uuid primary key default gen_random_uuid(),
 worker_id uuid not null references public.workers(id),
 worker_name_snapshot text not null,
 source_sunday date not null,
 source_week_start date not null,
 source_week_end date not null,
 eligible_from date not null,
 currency_code text not null,
 original_amount numeric(14,2) not null check(original_amount>0),
 remaining_amount numeric(14,2) not null check(remaining_amount>=0 and remaining_amount<=original_amount),
 reason text not null,
 evidence jsonb not null,
 created_by uuid references public.admins(id),
 created_actor text not null,
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 unique(worker_id,source_sunday,source_week_start)
);
create table public.payroll_recovery_allocation (
 recovery_id uuid not null references public.payroll_overpayment_recovery(id),
 payroll_line_id uuid not null references public.payroll_line(id) on delete cascade deferrable initially deferred,
 amount numeric(14,2) not null check(amount>0),
 consumed_at timestamptz,
 primary key(recovery_id,payroll_line_id)
);
create index payroll_recovery_allocation_line_idx on public.payroll_recovery_allocation(payroll_line_id);
create table public.payroll_recovery_audit (
 id bigint generated always as identity primary key,
 recovery_id uuid not null references public.payroll_overpayment_recovery(id),
 payroll_line_id uuid,
 action text not null,
 amount numeric(14,2) not null,
 actor uuid,
 actor_viewer_id uuid,
 database_actor text not null default session_user,
 details jsonb not null default '{}',
 created_at timestamptz not null default now()
);
create index payroll_recovery_audit_recovery_idx on public.payroll_recovery_audit(recovery_id,id);
alter table public.payroll_overpayment_recovery enable row level security;
alter table public.payroll_recovery_allocation enable row level security;
alter table public.payroll_recovery_audit enable row level security;
revoke all on public.payroll_overpayment_recovery,public.payroll_recovery_allocation,public.payroll_recovery_audit from anon,authenticated;
grant select on public.payroll_overpayment_recovery,public.payroll_recovery_allocation,public.payroll_recovery_audit to authenticated;
create policy recovery_admin_read on public.payroll_overpayment_recovery for select to authenticated using ((select public.is_admin()));
create policy recovery_allocation_admin_read on public.payroll_recovery_allocation for select to authenticated using ((select public.is_admin()));
create policy recovery_audit_admin_read on public.payroll_recovery_audit for select to authenticated using ((select public.is_admin()));

create function public.admin_get_payroll_recoveries(p_week date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if auth.uid() is null or not public.is_admin() or not exists(select 1 from public.admins where id=auth.uid() and is_active) then raise exception 'Active admin required' using errcode='42501';end if;
 if p_week is null or extract(isodow from p_week)<>1 then raise exception 'Monday required';end if;
 return coalesce((select jsonb_agg(to_jsonb(r)||jsonb_build_object(
 'worker_name',w.full_name,'employee_code',w.employee_code,'team_name',t.name,
 'available_amount',greatest(0,r.remaining_amount-coalesce((select sum(a.amount) from public.payroll_recovery_allocation a join public.payroll_line l on l.id=a.payroll_line_id join public.payroll_run pr on pr.id=l.payroll_run_id where a.recovery_id=r.id and a.consumed_at is null and pr.weekly_period_start<>p_week),0)),
 'status',case when r.remaining_amount=0 then 'recovered' when r.remaining_amount<r.original_amount then 'partial' else 'pending' end,
 'deductions',coalesce((select jsonb_agg(jsonb_build_object('amount',a.amount,'week_start',pr.weekly_period_start,'week_end',pr.weekly_period_end,'run_status',pr.status,'consumed_at',a.consumed_at)) from public.payroll_recovery_allocation a join public.payroll_line l on l.id=a.payroll_line_id join public.payroll_run pr on pr.id=l.payroll_run_id where a.recovery_id=r.id),'[]'))
 order by w.full_name) from public.payroll_overpayment_recovery r join public.workers w on w.id=r.worker_id left join public.teams t on t.id=w.team_id),'[]');
end $$;
revoke all on function public.admin_get_payroll_recoveries(date) from public,anon,authenticated;
grant execute on function public.admin_get_payroll_recoveries(date) to authenticated;

-- Reservations do not reduce debt. Only an atomic paid transition consumes it.
create function private.sync_payroll_recovery() returns trigger language plpgsql security definer set search_path='' as $$
declare pr public.payroll_run;r public.payroll_overpayment_recovery;a public.payroll_recovery_allocation;
 gross numeric;available numeric;deduct numeric;total numeric:=0;incoming numeric;items jsonb:='[]';
begin
 if tg_op='DELETE' then
  for a in select * from public.payroll_recovery_allocation where payroll_line_id=old.id loop
   if a.consumed_at is not null then raise exception 'Paid recovery immutable';end if;
   insert into public.payroll_recovery_audit(recovery_id,payroll_line_id,action,amount,actor,details) values(a.recovery_id,old.id,'reservation_released',a.amount,auth.uid(),jsonb_build_object('reason','draft line deleted'));
  end loop;
  return old;
 end if;
 select * into pr from public.payroll_run where id=new.payroll_run_id for update;
 if pr.payment_type<>'weekly' then return new;end if;
 if pr.status<>'draft' then raise exception 'Recovery may only be recalculated in Draft';end if;
 incoming:=coalesce((new.calculation_snapshot->>'recovery_amount')::numeric,0);
 if incoming<0 or incoming>coalesce(new.deduction_amount,0) then raise exception 'Invalid recovery snapshot';end if;
 -- Reconstruct from explicit stored components, never trust a browser net.
 gross:=round(new.base_amount+new.transport_amount+new.overtime_amount+new.holiday_amount+new.bonus_amount-(new.deduction_amount-incoming)-new.advance_amount+new.manual_adjustment_amount,2);
 available:=greatest(0,gross-coalesce((new.calculation_snapshot->>'sunday_carry_amount')::numeric,0));
 -- Serialize every allocation for this worker, including competing weeks.
 perform 1 from public.payroll_overpayment_recovery where worker_id=new.worker_id order by id for update;
 for a in select * from public.payroll_recovery_allocation where payroll_line_id=new.id loop
  if a.consumed_at is not null then raise exception 'Paid recovery immutable';end if;
  insert into public.payroll_recovery_audit(recovery_id,payroll_line_id,action,amount,actor,details) values(a.recovery_id,new.id,'reservation_released',a.amount,auth.uid(),jsonb_build_object('reason','draft refreshed'));
 end loop;
 delete from public.payroll_recovery_allocation where payroll_line_id=new.id;
 for r in select * from public.payroll_overpayment_recovery where worker_id=new.worker_id and eligible_from<=pr.weekly_period_start and remaining_amount>0 order by source_week_start,id loop
  if r.currency_code<>new.currency_code_snapshot then raise exception 'Recovery currency mismatch';end if;
  deduct:=least(available,greatest(0,r.remaining_amount-coalesce((select sum(amount) from public.payroll_recovery_allocation where recovery_id=r.id and consumed_at is null),0)));
  if deduct>0 then
   insert into public.payroll_recovery_allocation(recovery_id,payroll_line_id,amount) values(r.id,new.id,deduct);
   insert into public.payroll_recovery_audit(recovery_id,payroll_line_id,action,amount,actor,details) values(r.id,new.id,'reserved',deduct,auth.uid(),jsonb_build_object('week_start',pr.weekly_period_start,'week_end',pr.weekly_period_end));
   items:=items||jsonb_build_array(jsonb_build_object('id',r.id,'amount',deduct));
   available:=available-deduct;total:=total+deduct;
  end if;
 end loop;
 new.deduction_amount:=new.deduction_amount-incoming+total;
 new.final_amount:=gross-total;
 new.calculation_snapshot:=new.calculation_snapshot||jsonb_build_object('late_before_amount',new.final_amount+coalesce((new.calculation_snapshot->>'late_deduction')::numeric,0),'recovery_amount',total,'recovery_before_amount',gross,'recovery_allocations',items,'final_amount',new.final_amount);
 return new;
end $$;
revoke all on function private.sync_payroll_recovery() from public,anon,authenticated;
create trigger zz_payroll_recovery_line before insert or update on public.payroll_line for each row execute function private.sync_payroll_recovery();
create trigger zz_payroll_recovery_delete before delete on public.payroll_line for each row execute function private.sync_payroll_recovery();

create function private.consume_payroll_recovery() returns trigger language plpgsql security definer set search_path='' as $$
declare a record;
begin
 if new.payment_type<>'weekly' or new.status<>'paid' or old.status='paid' then return new;end if;
 -- Run status and all worker balances commit or roll back together.
 for a in select al.*,l.worker_id,l.calculation_snapshot,l.final_amount
 from public.payroll_recovery_allocation al join public.payroll_line l on l.id=al.payroll_line_id
 where l.payroll_run_id=new.id order by al.recovery_id loop
  if a.consumed_at is not null then raise exception 'Recovery already consumed';end if;
  update public.payroll_overpayment_recovery set remaining_amount=remaining_amount-a.amount,updated_at=now()
   where id=a.recovery_id and remaining_amount>=a.amount;
  if not found then raise exception 'Recovery balance changed; cannot pay';end if;
  update public.payroll_recovery_allocation set consumed_at=coalesce(new.paid_at,now()) where recovery_id=a.recovery_id and payroll_line_id=a.payroll_line_id;
  insert into public.payroll_recovery_audit(recovery_id,payroll_line_id,action,amount,actor,actor_viewer_id,details)
  values(a.recovery_id,a.payroll_line_id,'deducted',a.amount,new.paid_by,new.paid_by_viewer_id,jsonb_build_object('run_id',new.id,'week_start',new.weekly_period_start,'week_end',new.weekly_period_end,'paid_at',new.paid_at,'remaining_amount',(select remaining_amount from public.payroll_overpayment_recovery where id=a.recovery_id)));
 end loop;
 return new;
end $$;
revoke all on function private.consume_payroll_recovery() from public,anon,authenticated;
create trigger zz_payroll_recovery_paid after update of status on public.payroll_run for each row execute function private.consume_payroll_recovery();

-- This is an attested external cash payment, not a fabricated payroll snapshot.
do $$
declare n integer;total numeric;
begin
 if exists(select 1 from public.payroll_run where payment_type='weekly' and weekly_period_start='2026-11-23') then raise exception 'Source payroll changed; re-audit before seeding recovery';end if;
 select count(*),sum(amount) into n,total from public.worker_sunday_payment where work_date='2026-11-22' and payment_status='unpaid' and settled_payroll_run_id is null and currency_code='CDF';
 if n<>36 or total<>1394153.84 then raise exception 'Sunday source does not reconcile: %, %',n,total;end if;
 insert into public.payroll_overpayment_recovery(worker_id,worker_name_snapshot,source_sunday,source_week_start,source_week_end,eligible_from,currency_code,original_amount,remaining_amount,reason,evidence,created_by,created_actor)
 select s.worker_id,w.full_name,s.work_date,'2026-11-23','2026-11-28','2026-11-30',s.currency_code,s.amount,s.amount,
 'Sunday base incorrectly included in weekly payroll',
 jsonb_build_object('source_sunday_payment',to_jsonb(s),'physical_payment_date','2026-11-28','payment_evidence','Business administrator attests cash paid using old calculation; no saved payroll run exists','authorization','Explicit user request: forward recovery of CDF 1394153.84; excludes Sunday OT 37375','source_report_commit','e33c5e9266dec31ccaf16fab236cc56ca685bf2b'),
 auth.uid(),session_user from public.worker_sunday_payment s join public.workers w on w.id=s.worker_id
 where s.work_date='2026-11-22' and s.payment_status='unpaid' and s.settled_payroll_run_id is null and s.currency_code='CDF';
 insert into public.payroll_recovery_audit(recovery_id,action,amount,actor,details)
 select id,'created',original_amount,created_by,evidence||jsonb_build_object('created_actor',created_actor) from public.payroll_overpayment_recovery where source_week_start='2026-11-23';
end $$;
