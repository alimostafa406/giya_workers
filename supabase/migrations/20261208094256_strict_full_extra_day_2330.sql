-- Strict local-time eligibility, separate from approval/payment and work-date ownership.
create function private.full_extra_day_checkout_qualifies(p_checkout timestamptz,p_date date)
returns boolean language sql immutable set search_path='' as $$
 select coalesce(p_checkout>((p_date+time '23:30:00') at time zone 'Africa/Kinshasa'),false);
$$;
revoke all on function private.full_extra_day_checkout_qualifies(timestamptz,date) from public,anon,authenticated;

-- Compatibility name retained for existing callers; crossing midnight is no longer the rule.
create or replace function private.midnight_double_ot_date(p_worker uuid,p_date date)
returns boolean language sql stable security definer set search_path='' as $$
 select private.full_extra_day_checkout_qualifies(private.canonical_overtime_checkout(a,w),p_date)
 from public.attendance a join public.workers w on w.id=a.worker_id
 where a.worker_id=p_worker and a.attendance_date=p_date;
$$;

alter function private.extra_day_source(jsonb,uuid,date) rename to extra_day_before_strict_2330;
create function private.extra_day_source(config jsonb,p_worker uuid,p_date date)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare src jsonb; body jsonb; stored_decision text; c jsonb;
begin
 select decision into stored_decision from public.extra_day_overtime_review
 where rule_id=(config->>'id')::uuid and worker_id=p_worker and work_date=p_date;
 -- Keep the pre-policy evidence/fingerprint checks and positive approved wage snapshots.
 -- This does not make changed biometric evidence payable.
 if stored_decision in ('approved','rejected') then
   return private.extra_day_before_strict_2330(config,p_worker,p_date);
 end if;
 if config#>>'{session_settings,mode}'='midnight_canonical' then
   c:=jsonb_set(config,'{session_settings}',jsonb_build_object('mode','end_only_canonical','end','23:30:00','tolerance',0));
   src:=private.extra_day_before_strict_2330(c,p_worker,p_date);
 else
   src:=private.extra_day_before_strict_2330(config,p_worker,p_date);
 end if;
 body:=(src-'fingerprint')||jsonb_build_object('rule',config,
   'qualified',coalesce((src->>'qualified')::boolean,false)
     and private.full_extra_day_checkout_qualifies((src->>'end')::timestamptz,p_date),
   'eligibility_policy','strict_after_2330_v1',
   'qualifying_threshold',(p_date+time '23:30:00') at time zone 'Africa/Kinshasa');
 return body||jsonb_build_object('fingerprint',md5(body::text));
end $$;
revoke all on function private.extra_day_source(jsonb,uuid,date),private.extra_day_before_strict_2330(jsonb,uuid,date) from public,anon,authenticated;

-- Approved owns payment; pending/stale owns review; rejection releases hourly review.
create or replace function private.payroll_biometric_reviews_with_extra_days(p_start date,p_end date,p_extra_days jsonb)
returns jsonb language sql security definer set search_path='' as $$
 with owned as materialized(
 select (e->>'worker_id')::uuid worker_id,(e->>'work_date')::date work_date
 from jsonb_array_elements(p_extra_days)e where e->'payroll_source' is not null and e->'payroll_source'<>'null'::jsonb
 union
 select l.worker_id,(s->>'date')::date from public.payroll_line l join public.payroll_run r on r.id=l.payroll_run_id
 cross join lateral jsonb_array_elements(coalesce(l.attendance_summary_snapshot->'extra_day_premiums','[]'))s
 where l.attendance_period_start<=p_end and l.attendance_period_end>=p_start and r.status in('reviewed','finalized','paid')
 and s->>'date' between p_start::text and p_end::text and (s->>'extra_days')::numeric>0
 ), decisions as materialized(
 select distinct on(e->>'worker_id',e->>'work_date') (e->>'worker_id')::uuid worker_id,(e->>'work_date')::date work_date,e->>'status' status
 from jsonb_array_elements(p_extra_days)e
 order by e->>'worker_id',e->>'work_date',case e->>'status' when 'approved' then 0 when 'stale' then 1 when 'pending' then 2 else 3 end
 ), rows as materialized(
 select value item,ordinality ord from jsonb_array_elements(private.viewer_payroll_reviews_before_extra_day(p_start,p_end)) with ordinality
 ), qualified as(
 select *,private.full_extra_day_checkout_qualifies((item#>>'{attendance,canonical_final_checkout_at}')::timestamptz,(item#>>'{attendance,attendance_date}')::date) eligible from rows
 )
 select coalesce(jsonb_agg(item||jsonb_build_object(
 'extra_day_payable',o.worker_id is not null,
 'midnight_double_ot',eligible and coalesce(d.status,'pending')<>'rejected',
 'full_extra_day_review_status',case when o.worker_id is not null then 'approved' when d.status is not null then d.status when eligible then 'pending' else null end,
 'extra_day_review_blocked',o.worker_id is not null or d.status in('pending','approved','stale') or(eligible and coalesce(d.status,'pending')<>'rejected')) order by ord),'[]')
 from qualified q left join owned o on o.worker_id=(item#>>'{worker,id}')::uuid and o.work_date=(item#>>'{attendance,attendance_date}')::date
 left join decisions d on d.worker_id=(item#>>'{worker,id}')::uuid and d.work_date=(item#>>'{attendance,attendance_date}')::date;
$$;

-- The write-side guard must honor the same rejection release as the read side.
do $patch$ declare def text; begin
 def:=pg_get_functiondef('private.viewer_biometric_ot_core(date,jsonb,uuid,uuid,text)'::regprocedure);
 def:=replace(def,
 'coalesce(private.midnight_double_ot_date((entry->>''worker_id'')::uuid,p_date),false)',
 '(coalesce(private.midnight_double_ot_date((entry->>''worker_id'')::uuid,p_date),false) and not exists(select 1 from public.extra_day_overtime_review rejected where rejected.worker_id=(entry->>''worker_id'')::uuid and rejected.work_date=p_date and rejected.decision=''rejected''))');
 execute def;
 def:=pg_get_functiondef('public.admin_decide_extra_day(jsonb)'::regprocedure);
 def:=replace(def,'Double OT requires canonical checkout at or after midnight on the following day','Full Extra Day requires canonical checkout strictly after 23:30 Africa/Kinshasa');
 execute def;
end $patch$;

-- Authorized pending-only re-evaluation, with prior values retained in the existing audit history.
-- No new reviews, approvals, hourly decisions, attendance or payments are created here.
do $reevaluate$
declare r public.extra_day_overtime_review; src jsonb;
begin
 for r in select e.* from public.extra_day_overtime_review e join public.workers w on w.id=e.worker_id
 where w.team_id='82c10d8f-1d88-43a0-9b14-aa5343f28dac' and e.work_date between '2026-11-30' and '2026-12-05' and e.decision='pending'
 order by e.worker_id,e.work_date for update of e loop
   if private.extra_day_locked(r.worker_id,r.work_date) then raise exception 'Pending re-evaluation blocked by locked payroll';end if;
   src:=private.extra_day_source(r.rule_snapshot,r.worker_id,r.work_date);
   update public.extra_day_overtime_review set
     source_snapshot=src,source_fingerprint=src->>'fingerprint',currency_code=src->>'currency',version=r.version+1,
     history=r.history||jsonb_build_array(jsonb_build_object('action','strict_2330_pending_re_evaluation',
       'actor',current_user,'authorization','Explicit administrator request 2026-12-08; pending only','at',now(),
       'previous',to_jsonb(r)-'history','source',src,'eligible',(src->>'qualified')::boolean))
   where rule_id=r.rule_id and worker_id=r.worker_id and work_date=r.work_date;
   -- Unqualified remains nonpayable and projects as stale (fingerprint mismatch), not a fabricated rejection.
   if not coalesce((src->>'qualified')::boolean,false) then
     update public.extra_day_overtime_review set source_fingerprint=r.source_fingerprint
     where rule_id=r.rule_id and worker_id=r.worker_id and work_date=r.work_date;
   end if;
 end loop;
end $reevaluate$;
notify pgrst,'reload schema';
