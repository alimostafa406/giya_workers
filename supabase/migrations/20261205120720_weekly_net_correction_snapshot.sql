do $$ declare def text;begin
 def:=pg_get_functiondef('private.sync_payroll_recovery()'::regprocedure);
 def:=replace(def,'+new.manual_adjustment_amount,2);','+new.manual_adjustment_amount-coalesce((new.calculation_snapshot->>''weekly_net_correction_amount'')::numeric,0),2);');
 def:=replace(def,'new.final_amount:=gross-total;', 'new.final_amount:=gross-total+coalesce((new.calculation_snapshot->>''weekly_net_correction_amount'')::numeric,0);
 if new.final_amount<0 then raise exception ''Final net cannot be negative'';end if;
 new.calculation_snapshot:=new.calculation_snapshot||jsonb_build_object(''weekly_net_canonical_value'',gross-total);');
 execute def;
end $$;
create function private.assert_weekly_net_correction(l public.payroll_line) returns void
language plpgsql security definer set search_path='' as $$
declare r public.payroll_run;expected numeric:=0;
begin
 select * into r from public.payroll_run where id=l.payroll_run_id;
 if r.payment_type<>'weekly' then
  if coalesce((l.calculation_snapshot->>'weekly_net_correction_amount')::numeric,0)<>0 then raise exception 'Weekly correction cannot enter monthly payroll';end if;
  return;
 end if;
 select amount into expected from private.weekly_net_correction where worker_id=l.worker_id and week_start=r.weekly_period_start;
 if coalesce(expected,0)<>coalesce((l.calculation_snapshot->>'weekly_net_correction_amount')::numeric,0) then raise exception 'Weekly correction changed; refresh Draft';end if;
 if exists(select 1 from private.weekly_net_correction where worker_id=l.worker_id and week_start=r.weekly_period_start and amount<>0 and currency_code<>l.currency_code_snapshot) then raise exception 'Correction currency mismatch';end if;
end $$;
create function private.guard_weekly_net_correction() returns trigger
language plpgsql security definer set search_path='' as $$
declare l public.payroll_line;
begin
 if tg_table_name='payroll_line' then perform private.assert_weekly_net_correction(new);
 elsif new.payment_type='weekly' and new.status='reviewed' and old.status='draft' then
  for l in select * from public.payroll_line where payroll_run_id=new.id loop perform private.assert_weekly_net_correction(l);end loop;
 end if;
 return new;
end $$;
revoke all on function private.assert_weekly_net_correction(public.payroll_line),private.guard_weekly_net_correction() from public,anon,authenticated;
create trigger a_weekly_net_correction before insert or update on public.payroll_line for each row execute function private.guard_weekly_net_correction();
create trigger a_weekly_net_correction before update on public.payroll_run for each row execute function private.guard_weekly_net_correction();
notify pgrst,'reload schema';
