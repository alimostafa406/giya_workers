-- Explicit admin transfer, reusing existing reviews, wage snapshots and payroll ownership.
alter function private.extra_day_source(jsonb,uuid,date) rename to extra_day_before_manual_transfer;
create function private.extra_day_source(config jsonb,p_worker uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare body jsonb; a public.attendance; w public.workers; fp text; t text; payment text; class text; final_at timestamptz;
begin
 if config->'session_settings'->>'mode' is distinct from 'manual_biometric_transfer' then return private.extra_day_before_manual_transfer(config,p_worker,p_date); end if;
 body:=private.extra_day_before_manual_transfer(jsonb_set(config,'{session_settings}',jsonb_build_object('mode','end_only_canonical','end','17:30:00','tolerance',0)),p_worker,p_date)-'fingerprint';
 select * into a from public.attendance where worker_id=p_worker and attendance_date=p_date;
 select * into w from public.workers where id=p_worker;
 select name into t from public.teams where id=w.team_id;
 select payment_type into payment from public.worker_payroll_profile where worker_id=w.id;
 select classification into class from public.worker_staff_classification where worker_id=w.id;
 fp:=private.biometric_ot_fingerprint(a,w,t,payment,coalesce(class,'normal'));
 final_at:=private.canonical_overtime_checkout(a,w);
 body:=body||jsonb_build_object('rule',config,'manual_transfer',true,'biometric_source_fingerprint',fp,
  'qualified',coalesce((body->>'qualified')::boolean,false) and a.attendance_source='biometric' and not coalesce(a.manual_override,false)
   and a.check_out is not null and t<>'Chauffeur' and extract(isodow from p_date)<>7
   and final_at>(p_date+time '17:30') at time zone 'Africa/Kinshasa');
 return body||jsonb_build_object('fingerprint',md5(body::text));
end $$;
revoke all on function private.extra_day_before_manual_transfer(jsonb,uuid,date),private.extra_day_source(jsonb,uuid,date) from public,anon,authenticated;

create function public.admin_transfer_biometric_to_extra_day(p_date date,p_entries jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare e jsonb; w public.workers; a public.attendance; hourly public.worker_biometric_overtime_review;
 old public.extra_day_overtime_review; rule public.extra_day_overtime_rule; src jsonb; config jsonb; answer jsonb:='[]';
begin
 perform private.extra_day_require_admin();
 if p_date is null or p_date>(now() at time zone 'Africa/Kinshasa')::date or jsonb_typeof(p_entries) is distinct from 'array' or jsonb_array_length(p_entries) not between 1 and 200 then raise exception 'Invalid transfer batch';end if;
 if (select count(distinct value->>'worker_id') from jsonb_array_elements(p_entries))<>jsonb_array_length(p_entries) then raise exception 'Duplicate worker';end if;
 lock table public.payroll_run in share mode;
 for e in select value from jsonb_array_elements(p_entries) order by value->>'worker_id' loop
  perform pg_advisory_xact_lock(hashtextextended((e->>'worker_id')||':'||p_date::text||':extra_day',0));
  perform pg_advisory_xact_lock(hashtextextended((e->>'worker_id')||':'||p_date::text||':biometric_ot',0));
  select * into strict w from public.workers where id=(e->>'worker_id')::uuid;
  perform pg_advisory_xact_lock(hashtextextended(w.team_id::text||':'||p_date::text||':daily_extra_review',0));
  if private.extra_day_locked(w.id,p_date) then raise exception 'Payroll locked';end if;
  select * into strict a from public.attendance where worker_id=w.id and attendance_date=p_date for update;
  select * into hourly from public.worker_biometric_overtime_review where worker_id=w.id and attendance_date=p_date for update;
  if hourly.decision is not null and hourly.decision<>'pending' then raise exception 'Only pending hourly reviews may be transferred';end if;
  if (e->>'expected_version')::integer is distinct from coalesce(hourly.version,0) then raise exception 'Review changed; reload';end if;
  if exists(select 1 from public.worker_weekly_overtime_override where worker_id=w.id and p_date between week_start and week_start+5 and minutes>0)
   or exists(select 1 from public.worker_manual_overtime_exception where worker_id=w.id and work_date=p_date and active)
   or coalesce(a.manual_override,false) then raise exception 'Existing manual payment overlaps; review separately';end if;
  if (select count(*) from public.extra_day_overtime_review where worker_id=w.id and work_date=p_date)>1 then raise exception 'Multiple full-day reviews require separate resolution';end if;
  select * into old from public.extra_day_overtime_review where worker_id=w.id and work_date=p_date for update;
  if old.decision='approved' then raise exception 'Full day already approved';end if;
  insert into public.extra_day_overtime_rule(name,enabled,team_ids,worker_ids,start_date,end_date,start_time,window_end,minimum_minutes,actor,review_mode,session_settings)
  values('Manual biometric transfer',false,array[w.team_id],'{}',p_date,p_date,'00:00','23:59:59.999999',1,auth.uid(),'daily_window','{"mode":"manual_biometric_transfer"}')
  on conflict ((team_ids[1]),start_date,session_settings) where review_mode='daily_window' do nothing;
  select * into strict rule from public.extra_day_overtime_rule where review_mode='daily_window' and team_ids[1]=w.team_id and start_date=p_date and session_settings='{"mode":"manual_biometric_transfer"}'::jsonb;
  config:=to_jsonb(rule)-'history';
  src:=private.extra_day_source(config,w.id,p_date);
  if not coalesce((src->>'qualified')::boolean,false) or src->>'configuration_error' is not null then raise exception 'Valid pending biometric evidence and daily wage required';end if;
  if e->>'source_fingerprint' is distinct from src->>'biometric_source_fingerprint' then raise exception 'Biometric evidence changed; reload';end if;
  if old.worker_id is null then
   insert into public.extra_day_overtime_review(rule_id,worker_id,work_date,rule_snapshot,source_snapshot,source_fingerprint,currency_code,history)
   values(rule.id,w.id,p_date,config,src,src->>'fingerprint',src->>'currency',jsonb_build_array(jsonb_build_object('action','manual_biometric_transfer','actor',auth.uid(),'at',now(),'hourly_review',to_jsonb(hourly),'source',src)));
  else
   update public.extra_day_overtime_review set rule_snapshot=config,source_snapshot=src,source_fingerprint=src->>'fingerprint',currency_code=src->>'currency',
    decision='pending',approved_amount=0,version=old.version+1,actor=auth.uid(),decided_at=null,
    history=old.history||jsonb_build_array(jsonb_build_object('action','manual_biometric_transfer','actor',auth.uid(),'at',now(),'previous',to_jsonb(old)-'history','hourly_review',to_jsonb(hourly),'source',src))
   where rule_id=old.rule_id and worker_id=old.worker_id and work_date=old.work_date;
  end if;
  answer:=answer||jsonb_build_array(jsonb_build_object('worker_id',w.id,'work_date',p_date,'status','pending'));
 end loop;
 return answer;
end $$;
revoke all on function public.admin_transfer_biometric_to_extra_day(date,jsonb) from public,anon,authenticated;
grant execute on function public.admin_transfer_biometric_to_extra_day(date,jsonb) to authenticated;

-- The manual mode bypasses only midnight qualification, never evidence/wage/locks.
do $patch$ declare def text; begin
 def:=pg_get_functiondef('public.admin_decide_extra_day(jsonb)'::regprocedure);
 if position('if old.decision<>''approved'' and not coalesce(private.midnight_double_ot_date' in def)=0 then raise exception 'Unexpected full-day approval definition';end if;
 def:=replace(def,'if old.decision<>''approved'' and not coalesce(private.midnight_double_ot_date',
 'if old.rule_snapshot->''session_settings''->>''mode'' is distinct from ''manual_biometric_transfer'' and old.decision<>''approved'' and not coalesce(private.midnight_double_ot_date');
 execute def;
 def:=pg_get_functiondef('public.admin_get_extra_day_end_reviews(date,uuid,time,integer)'::regprocedure);
 if position('or (value->''review''->>''decision'' in' in def)=0 then raise exception 'Unexpected full-day list definition';end if;
 def:=replace(def,'or (value->''review''->>''decision'' in',
 'or (value->''review''->''rule_snapshot''->''session_settings''->>''mode''=''manual_biometric_transfer'' and value->''source''->''worker''->>''team_id''=p_team::text) or (value->''review''->>''decision'' in');
 execute def;
end $patch$;
notify pgrst,'reload schema';
