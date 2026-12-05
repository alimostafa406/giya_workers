begin;
select set_config('request.jwt.claim.sub',(select id::text from public.admins where is_active order by id limit 1),true);
do $$ declare ids uuid[]:=array[]::uuid[];id uuid;choice text;d date:='1999-01-04';review jsonb;result jsonb;before_row jsonb;i int;begin
 if exists(select 1 from private.supervisor_review_draft where attendance_date=d) then raise exception 'Fixture date occupied';end if;
 for i in 1..5 loop
  id:=gen_random_uuid();ids:=array_append(ids,id);
  insert into public.workers(id,full_name,employee_code,is_active) values(id,'LATE EVIDENCE TEST','TEST-LATE-'||id,false);
 end loop;
 review:=jsonb_build_object('workers',(select jsonb_agg(jsonb_build_object('id',x)) from unnest(ids) x),'teams','[]'::jsonb,'attendance','[]'::jsonb,'read_only',false);
 -- Canonical attendance applied days later resolves only the undecided worker.
 insert into public.attendance(worker_id,attendance_date,status,check_in,check_out,attendance_source,manual_override)
 values(ids[5],d,'present','08:00','18:00','biometric',false);
 result:=private.supervisor_actionable_review(d,review);
 assert jsonb_array_length(result->'workers')=4,'Late canonical biometric attendance not consumed';
 assert jsonb_array_length(review->'workers')=5,'Original roster changed';
 insert into private.supervisor_review_daily_snapshot(attendance_date,cutoff_at,finalized_by,workers) values(d,(d+time '11:00') at time zone 'Africa/Kinshasa',auth.uid(),review->'workers');
 insert into private.supervisor_review_draft(attendance_date,snapshot_token,official_token,results,revision,status,updated_by)
 values(d,'fixture','fixture',jsonb_build_object(ids[1]::text,'A',ids[2]::text,'P',ids[3]::text,'O',ids[4]::text,'M'),1,'draft',auth.uid());
 for i in 1..4 loop
  choice:=(array['A','P','O','M'])[i];
  insert into public.attendance(worker_id,attendance_date,status,attendance_source,manual_override,biometric_sync_metadata)
  values(ids[i],d,case when choice in ('P','O') then 'present' else 'absent' end,'manual',true,
   jsonb_build_object('supervisor_morning_review',jsonb_build_object('source','supervisor_sheet','choice',choice)));
  select to_jsonb(a) into before_row from public.attendance a where worker_id=ids[i] and attendance_date=d;
  update public.attendance set status='present',attendance_source='biometric',manual_override=false,check_in='08:00',check_out='18:00'
   where worker_id=ids[i] and attendance_date=d;
  assert before_row=(select to_jsonb(a) from public.attendance a where worker_id=ids[i] and attendance_date=d),'Saved choice overwritten';
 end loop;
 result:=private.supervisor_actionable_review(d,review);
 assert jsonb_array_length(result->'workers')=4,'Saved choices removed';
 -- An attendance insert cannot race ahead of a saved draft choice either.
 delete from public.attendance where worker_id=ids[1] and attendance_date=d;
 insert into public.attendance(worker_id,attendance_date,status,check_in,attendance_source,manual_override)
 values(ids[1],d,'present','08:00','biometric',false);
 assert not exists(select 1 from public.attendance where worker_id=ids[1] and attendance_date=d),'Saved draft A bypassed';
end $$;
rollback;
select 'PASS: historical biometric resolution; unchanged population; saved draft and official A/P/O/M protected; rollback only' result;
