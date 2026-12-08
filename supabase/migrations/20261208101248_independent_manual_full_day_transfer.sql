-- Automatic time eligibility and explicit manual transfer are independent.
create function private.full_extra_day_source_type(config jsonb) returns text
language sql immutable set search_path='' as $$
 select case when config#>>'{session_settings,mode}'='manual_biometric_transfer'
 then 'manual_transfer_from_biometric_ot' else 'automatic_after_2330' end;
$$;
create function private.full_extra_day_source_eligible(p_source text,p_checkout timestamptz,p_date date,p_valid_biometric boolean)
returns boolean language sql immutable set search_path='' as $$
 select case when p_source='manual_transfer_from_biometric_ot'
 then coalesce(p_valid_biometric,false) and p_checkout is not null
 when p_source='automatic_after_2330' then private.full_extra_day_checkout_qualifies(p_checkout,p_date)
 else false end;
$$;
revoke all on function private.full_extra_day_source_type(jsonb),private.full_extra_day_source_eligible(text,timestamptz,date,boolean) from public,anon,authenticated;

alter function private.extra_day_source(jsonb,uuid,date) rename to extra_day_before_independent_manual;
create function private.extra_day_source(config jsonb,p_worker uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare src jsonb;body jsonb;saved public.extra_day_overtime_review;a public.attendance;w public.workers;
 team_name text;payment text;class text;final_at timestamptz;valid boolean;
 ignored text[]:=array['fingerprint','qualified','daily_wage','proposed_premium','currency','configuration_error','eligibility_policy','source_type','qualifying_threshold','special_end','tolerance_minutes'];
begin
 src:=private.extra_day_before_independent_manual(config,p_worker,p_date);
 if private.full_extra_day_source_type(config)<>'manual_transfer_from_biometric_ot' then return src;end if;
 select * into a from public.attendance where worker_id=p_worker and attendance_date=p_date;
 select * into w from public.workers where id=p_worker;
 select name into team_name from public.teams where id=w.team_id;
 select payment_type into payment from public.worker_payroll_profile where worker_id=p_worker;
 select coalesce(classification,'normal') into class from public.worker_staff_classification where worker_id=p_worker;
 final_at:=private.canonical_overtime_checkout(a,w);
 valid:=a.attendance_source='biometric' and not coalesce(a.manual_override,false) and a.check_out is not null
   and a.status in('present','late','half_day') and payment in('weekly','monthly') and team_name<>'Chauffeur'
   and coalesce(class,'normal')='normal' and extract(isodow from p_date)<>7
   and(w.operational_start_date is null or w.operational_start_date<=p_date)
   and config->'team_ids' ? w.team_id::text and p_date between (config->>'start_date')::date and(config->>'end_date')::date;
 body:=(src-'fingerprint')||jsonb_build_object('rule',config,'manual_transfer',true,
   'source_type','manual_transfer_from_biometric_ot','eligibility_policy','admin_manual_transfer_v1',
   'end',final_at,'qualifying_threshold',null,
   'biometric_source_fingerprint',private.biometric_ot_fingerprint(a,w,team_name,payment,coalesce(class,'normal')),
   'qualified',private.full_extra_day_source_eligible('manual_transfer_from_biometric_ot',final_at,p_date,valid));
 select * into saved from public.extra_day_overtime_review
 where rule_id=(config->>'id')::uuid and worker_id=p_worker and work_date=p_date;
 -- Policy metadata changes must not stale approved wages or a rejection that releases hourly review.
 -- Actual attendance/device evidence, identity, work-date and scope still have to match.
 if saved.decision in('approved','rejected') and (body-ignored)=(saved.source_snapshot-ignored)
   and(saved.decision='rejected' or((body->>'qualified')::boolean
     and(saved.source_snapshot->>'daily_wage')::numeric>0 and nullif(saved.source_snapshot->>'currency','') is not null)) then
   return saved.source_snapshot;
 end if;
 return body||jsonb_build_object('fingerprint',md5(body::text));
end $$;
revoke all on function private.extra_day_source(jsonb,uuid,date),private.extra_day_before_independent_manual(jsonb,uuid,date) from public,anon,authenticated;

do $patch$ declare def text;needle text;
begin
 def:=pg_get_functiondef('public.admin_decide_extra_day(jsonb)'::regprocedure);
 needle:='if (old.decision<>''approved'' or old.source_fingerprint is distinct from src->>''fingerprint'')';
 if position(needle in def)=0 then raise exception 'Unexpected full-day approval guard';end if;
 def:=replace(def,needle,'if private.full_extra_day_source_type(old.rule_snapshot)<>''manual_transfer_from_biometric_ot'' and (old.decision<>''approved'' or old.source_fingerprint is distinct from src->>''fingerprint'')');
 execute def;
 -- Expose source types without rewriting historical source fingerprints or decisions.
 def:=pg_get_functiondef('private.extra_day_reviews_before_manual(date,date)'::regprocedure);
 needle:='''rule_id'',s.rule_id,''worker_id'',s.worker_id';
 if position(needle in def)=0 then raise exception 'Unexpected canonical full-day read';end if;
 execute replace(def,needle,'''source_type'',private.full_extra_day_source_type(s.rule_snapshot),'||needle);
 def:=pg_get_functiondef('public.admin_get_extra_day_reviews(date,date)'::regprocedure);
 needle:='''rule_id'',r.rule_id,''worker_id'',r.worker_id';
 if position(needle in def)=0 then raise exception 'Unexpected admin full-day read';end if;
 execute replace(def,needle,'''source_type'',private.full_extra_day_source_type(r.rule_snapshot),'||needle);
 def:=pg_get_functiondef('private.payroll_extra_day_reviews(date,date)'::regprocedure);
 needle:='''status'',''approved'',''manual_exception''';
 if position(needle in def)=0 then raise exception 'Unexpected manual-exception projection';end if;
 execute replace(def,needle,'''source_type'',''manual_exception'','||needle);
end $patch$;

alter function private.payroll_biometric_reviews_with_extra_days(date,date,jsonb) rename to payroll_biometric_before_source_types;
create function private.payroll_biometric_reviews_with_extra_days(p_start date,p_end date,p_extra_days jsonb)
returns jsonb language sql security definer set search_path='' as $$
 select coalesce(jsonb_agg(b||jsonb_build_object('full_extra_day_source_type',coalesce((
  select e->>'source_type' from jsonb_array_elements(p_extra_days)e
  where e->>'worker_id'=b#>>'{worker,id}' and e->>'work_date'=b#>>'{attendance,attendance_date}'
  order by case e->>'status' when 'approved' then 0 when 'stale' then 1 when 'pending' then 2 else 3 end limit 1
 ),'automatic_after_2330')) order by ord),'[]')
 from jsonb_array_elements(private.payroll_biometric_before_source_types(p_start,p_end,p_extra_days)) with ordinality rows(b,ord);
$$;
revoke all on function private.payroll_biometric_reviews_with_extra_days(date,date,jsonb),private.payroll_biometric_before_source_types(date,date,jsonb) from public,anon,authenticated;
notify pgrst,'reload schema';
