begin;
set local statement_timeout='45s';
do $test$
declare actor uuid; entry jsonb; r public.extra_day_overtime_review; src jsonb; result jsonb; a_before jsonb; e_before jsonb; i int; wage_blocked boolean:=false;
 w uuid:='705678f7-d2a3-4088-b86b-9381d205ab96';d date:='2026-12-03';
begin
 select id into actor from public.admins where is_active limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 select to_jsonb(a) into a_before from public.attendance a where worker_id=w and attendance_date=d;
 select jsonb_agg(to_jsonb(e) order by id) into e_before from public.biometric_attendance_events e where worker_id=w and attendance_date=d;
 select value into src from jsonb_array_elements(public.admin_get_biometric_overtime_review(d,d)) where value->'worker'->>'id'=w::text;
 entry:=jsonb_build_object('worker_id',w,'source_fingerprint',src->>'source_fingerprint','expected_version',coalesce((src->'review'->>'version')::integer,0));
 perform public.admin_transfer_biometric_to_extra_day(d,jsonb_build_array(entry));
 select * into strict r from public.extra_day_overtime_review where worker_id=w and work_date=d;
 if r.decision<>'pending' or r.approved_amount<>0 then raise exception 'Transfer paid automatically';end if;
 for i in 1..2 loop
  select value into src from jsonb_array_elements(public.admin_get_biometric_overtime_review(d,d)) where value->'worker'->>'id'=w::text;
  if src->'full_day_transfer'->>'rule_id' is distinct from r.rule_id::text or not (src->>'extra_day_review_blocked')::boolean then raise exception 'Public refresh lost linkage';end if;
  result:=public.admin_get_extra_day_end_reviews(d,'82c10d8f-1d88-43a0-9b14-aa5343f28dac','00:00',0);
  if not exists(select 1 from jsonb_array_elements(result) x where x->>'worker_id'=w::text and x->>'status'='pending') then raise exception 'Full-day refresh missing pending record';end if;
 end loop;
 src:=private.extra_day_source(r.rule_snapshot,w,d);
 begin
  perform public.admin_decide_extra_day(jsonb_build_array(jsonb_build_object('worker_id',w,'work_date',d,'rule_id',r.rule_id,'expected_version',r.version,'source_fingerprint',src->>'fingerprint','decision','approved')));
 exception when others then if sqlerrm like '%canonical daily wage required%' then wage_blocked:=true;else raise;end if;end;
 if not wage_blocked then raise exception 'Missing wage approval protection lost';end if;
 perform public.admin_decide_extra_day(jsonb_build_array(jsonb_build_object('worker_id',w,'work_date',d,'rule_id',r.rule_id,'expected_version',r.version,'source_fingerprint',src->>'fingerprint','decision','rejected')));
 for i in 1..2 loop
  select value into src from jsonb_array_elements(public.admin_get_biometric_overtime_review(d,d)) where value->'worker'->>'id'=w::text;
  if (src->>'extra_day_review_blocked')::boolean or src->'full_day_transfer'->>'decision'<>'rejected' then raise exception 'Rejected transfer did not release after refresh';end if;
 end loop;
 if a_before is distinct from (select to_jsonb(a) from public.attendance a where worker_id=w and attendance_date=d) then raise exception 'Attendance changed';end if;
 if e_before is distinct from (select jsonb_agg(to_jsonb(e) order by id) from public.biometric_attendance_events e where worker_id=w and attendance_date=d) then raise exception 'Events changed';end if;
end $test$;
rollback;
select 'PASS: aristote Dec 3 missing wage pending transfer, twice-refreshed public reads, rejection releases, approval blocked, raw unchanged; rolled back' result;
