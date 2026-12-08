-- New weekly snapshots are Monday-Saturday only. Sunday ledgers/history are untouched.
create function private.weekly_snapshot_has_sunday(l public.payroll_line)
returns boolean language sql immutable set search_path='' as $$
 select coalesce((l.calculation_snapshot->>'sunday_carry_amount')::numeric,0)<>0
 or coalesce(l.attendance_summary_snapshot->'sunday_payments','[]'::jsonb) not in ('[]'::jsonb,'null'::jsonb);
$$;
revoke all on function private.weekly_snapshot_has_sunday(public.payroll_line) from public,anon,authenticated;
create function private.guard_weekly_without_sunday()
returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from public.payroll_run where id=new.payroll_run_id and payment_type='weekly')
   and private.weekly_snapshot_has_sunday(new) then
   raise exception 'Sunday payroll is separate: remove Sunday components from weekly Draft';
 end if;
 return new;
end $$;
revoke all on function private.guard_weekly_without_sunday() from public,anon,authenticated;
create trigger payroll_line_weekly_without_sunday before insert or update on public.payroll_line
for each row execute function private.guard_weekly_without_sunday();
notify pgrst,'reload schema';
