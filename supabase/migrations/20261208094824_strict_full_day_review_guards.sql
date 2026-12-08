-- Complete the same ownership checks at payroll persistence and explicit re-approval.
do $patch$ declare def text; needle text; replacement text; name text;
begin
 needle:='private.midnight_double_ot_date(a.worker_id,a.attendance_date)';
 replacement:='(private.midnight_double_ot_date(a.worker_id,a.attendance_date) and not exists(select 1 from public.extra_day_overtime_review rejected where rejected.worker_id=a.worker_id and rejected.work_date=a.attendance_date and rejected.decision=''rejected''))';
 foreach name in array array['private.assert_extra_day_payroll(public.payroll_line)','private.guard_extra_day_weekly_override()'] loop
   def:=pg_get_functiondef(name::regprocedure);
   if position(needle in def)=0 then raise exception 'Unexpected ownership guard: %',name;end if;
   execute replace(def,needle,replacement);
 end loop;
 def:=pg_get_functiondef('public.admin_decide_extra_day(jsonb)'::regprocedure);
 needle:='if e->>''decision''=''approved'' then';
 if position(needle in def)=0 then raise exception 'Unexpected approval function';end if;
 def:=replace(def,needle,needle||'
   if (old.decision<>''approved'' or old.source_fingerprint is distinct from src->>''fingerprint'')
    and not private.full_extra_day_checkout_qualifies((src->>''end'')::timestamptz,old.work_date)
   then raise exception ''Full Extra Day requires checkout strictly after 23:30 Africa/Kinshasa'';end if;');
 execute def;
end $patch$;
notify pgrst,'reload schema';
