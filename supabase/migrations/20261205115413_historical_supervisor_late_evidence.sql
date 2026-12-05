-- Historical population stays immutable; only its actionable projection changes.
do $patch$ declare def text;begin
 def:=pg_get_functiondef('private.supervisor_actionable_review(date,jsonb)'::regprocedure);
 if position('and cardinality(private.outside_work_evidence_ids' in def)=0 then raise exception 'Unexpected actionable review';end if;
 def:=replace(def,'and cardinality(private.outside_work_evidence_ids((w->>''id'')::uuid,p_date))=0;',
 $replace$and cardinality(private.outside_work_evidence_ids((w->>'id')::uuid,p_date))=0
 and (draft.status='finalized' or coalesce((review->>'read_only')::boolean,false)
  or draft.results->>(w->>'id') in ('A','P','O','M')
  or not exists(select 1 from public.attendance a
   where a.worker_id=(w->>'id')::uuid and a.attendance_date=p_date
    and a.attendance_source='biometric' and not coalesce(a.manual_override,false)
    and a.status in ('present','late','half_day')
    and (a.check_in is not null or a.check_out is not null)
    and coalesce(a.biometric_sync_metadata->'supervisor_morning_review'->>'choice','') not in ('A','P','O','M')));$replace$);
 execute def;
end $patch$;

-- A saved choice is authoritative even while its sheet is still a draft.
-- This guard touches neither raw event storage nor Outside Work application.
create function private.preserve_saved_supervisor_biometric_choice() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.attendance_source='biometric' and (
  exists(select 1 from private.supervisor_review_draft d
   where d.attendance_date=new.attendance_date
    and d.results->>new.worker_id::text in ('A','P','O','M'))
  or (tg_op='UPDATE' and old.biometric_sync_metadata->'supervisor_morning_review'->>'source'='supervisor_sheet'
   and old.biometric_sync_metadata->'supervisor_morning_review'->>'choice' in ('A','P','O','M'))
 ) then
  if tg_op='UPDATE' then return old;else return null;end if;
 end if;
 return new;
end $$;
revoke all on function private.preserve_saved_supervisor_biometric_choice() from public,anon,authenticated;
create trigger preserve_saved_supervisor_biometric_choice before insert or update on public.attendance
for each row execute function private.preserve_saved_supervisor_biometric_choice();
notify pgrst,'reload schema';
