begin;
set local statement_timeout='45s';
do $test$
declare actor uuid; entries jsonb; result jsonb; r public.extra_day_overtime_review; src jsonb; reviews jsonb; before_a text; before_e text; ids uuid[]; n int; blocked boolean:=false;
begin
 select id into actor from public.admins where is_active limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 perform set_config('request.jwt.claims',jsonb_build_object('sub',actor,'role','authenticated')::text,true);
 select array_agg(w.id) into ids from public.workers w where w.employee_code in ('162','342');
 if cardinality(ids)<>2 then raise exception 'Expected GEDEON and kembo';end if;
 select md5(jsonb_agg(to_jsonb(a) order by a.id)::text) into before_a from public.attendance a where worker_id=any(ids) and attendance_date='2026-12-02';
 select md5(jsonb_agg(to_jsonb(e) order by e.id)::text) into before_e from public.biometric_attendance_events e where worker_id=any(ids) and attendance_date='2026-12-02';
 select jsonb_agg(jsonb_build_object('worker_id',value->'worker'->>'id','source_fingerprint',value->>'source_fingerprint','expected_version',coalesce((value->'review'->>'version')::integer,0))) into entries
 from jsonb_array_elements(private.viewer_payroll_reviews_before_extra_day('2026-12-02','2026-12-02')) where (value->'worker'->>'id')::uuid=any(ids);
 if jsonb_array_length(entries)<>2 then raise exception 'Two pending sources required';end if;
 begin
  perform public.admin_transfer_biometric_to_extra_day('2026-12-02',jsonb_set(entries,'{1,source_fingerprint}','"stale"'));
  raise exception 'Invalid bulk transfer accepted';
 exception when others then if sqlerrm not like '%Biometric evidence changed%' then raise;end if;end;
 if exists(select 1 from public.extra_day_overtime_review where worker_id=any(ids) and work_date='2026-12-02') then raise exception 'Failed bulk left partial transfer';end if;
 result:=public.admin_transfer_biometric_to_extra_day('2026-12-02',jsonb_build_array(entries->0));
 result:=public.admin_transfer_biometric_to_extra_day('2026-12-02',entries);
 if (select count(*) from public.extra_day_overtime_review where worker_id=any(ids) and work_date='2026-12-02')<>2 then raise exception 'Duplicate transfer';end if;
 for r in select * from public.extra_day_overtime_review where worker_id=any(ids) and work_date='2026-12-02' loop
  if r.decision<>'pending' or r.approved_amount<>0 then raise exception 'Transfer paid automatically';end if;
  reviews:=private.payroll_biometric_reviews_with_extra_days('2026-12-02','2026-12-02',private.payroll_extra_day_reviews('2026-12-02','2026-12-02'));
  if not exists(select 1 from jsonb_array_elements(reviews) x where x->'worker'->>'id'=r.worker_id::text and (x->>'extra_day_review_blocked')::boolean) then raise exception 'Hourly not blocked';end if;
  begin
   perform public.admin_decide_biometric_overtime('2026-12-02',jsonb_build_array(jsonb_build_object('worker_id',r.worker_id,'decision','approved','minutes',60,'expected_version',0,'source_fingerprint','test')));
   raise exception 'Hourly approval was allowed';
  exception when others then if sqlerrm not like '%priority%' then raise;end if;end;
  src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
  if not (src->>'qualified')::boolean then raise exception 'Manual source not qualified';end if;
  begin
   perform public.admin_decide_extra_day(jsonb_build_array(jsonb_build_object('worker_id',r.worker_id,'work_date',r.work_date,'rule_id',r.rule_id,'expected_version',r.version,'source_fingerprint','outdated','decision','approved')));
   raise exception 'Stale source accepted';
  exception when others then if sqlerrm not like '%Evidence/wage changed%' then raise;end if;end;
  result:=public.admin_get_extra_day_end_reviews(r.work_date,(src->'worker'->>'team_id')::uuid,'00:00',0);
  if not exists(select 1 from jsonb_array_elements(result) x where x->>'worker_id'=r.worker_id::text and x->>'status'='pending') then raise exception 'Missing full-day page candidate';end if;
  perform public.admin_decide_extra_day(jsonb_build_array(jsonb_build_object('worker_id',r.worker_id,'work_date',r.work_date,'rule_id',r.rule_id,'expected_version',r.version,'source_fingerprint',src->>'fingerprint','decision','rejected')));
  reviews:=private.payroll_biometric_reviews_with_extra_days('2026-12-02','2026-12-02',private.payroll_extra_day_reviews('2026-12-02','2026-12-02'));
  if not exists(select 1 from jsonb_array_elements(reviews) x where x->'worker'->>'id'=r.worker_id::text and not (x->>'extra_day_review_blocked')::boolean) then raise exception 'Rejection did not release hourly';end if;
  if private.extra_day_owns_hourly_date(r.worker_id,r.work_date) then raise exception 'Rejected full-day remains payable';end if;
 end loop;
 -- Explicit approval is exercised only inside this rolled-back test.
 select * into r from public.extra_day_overtime_review where worker_id=ids[1] and work_date='2026-12-02';
 src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
 perform public.admin_decide_extra_day(jsonb_build_array(jsonb_build_object('worker_id',r.worker_id,'work_date',r.work_date,'rule_id',r.rule_id,'expected_version',r.version,'source_fingerprint',src->>'fingerprint','decision','approved')));
 if jsonb_array_length(private.extra_day_payroll_sources(r.worker_id,r.work_date,r.work_date))<>1 then raise exception 'Full day not paid once';end if;
 if not private.extra_day_owns_hourly_date(r.worker_id,r.work_date) then raise exception 'Approved ownership missing';end if;
 reviews:=private.payroll_biometric_reviews_with_extra_days('2026-12-02','2026-12-02',private.payroll_extra_day_reviews('2026-12-02','2026-12-02'));
 if not exists(select 1 from jsonb_array_elements(reviews) x where x->'worker'->>'id'=r.worker_id::text and (x->>'extra_day_payable')::boolean) then raise exception 'Hourly payable exclusion missing';end if;
 if before_a is distinct from (select md5(jsonb_agg(to_jsonb(a) order by a.id)::text) from public.attendance a where worker_id=any(ids) and attendance_date='2026-12-02') then raise exception 'Attendance mutated';end if;
 if before_e is distinct from (select md5(jsonb_agg(to_jsonb(e) order by e.id)::text) from public.biometric_attendance_events e where worker_id=any(ids) and attendance_date='2026-12-02') then raise exception 'Biometrics mutated';end if;
 perform set_config('request.jwt.claim.sub','',true);
 perform set_config('request.jwt.claims','{}',true);
 begin perform public.admin_transfer_biometric_to_extra_day('2026-12-02',entries);exception when insufficient_privilege then blocked:=true;end;
 if not blocked then raise exception 'Non-admin not blocked';end if;
end $test$;
rollback;
select 'PASS: GEDEON/kembo single + bulk, pending, idempotent, hourly blocked, page visible, rejection releases, raw unchanged, stale rejected, approved full-day source exactly once, non-admin rejected; all test data rolled back' result;
