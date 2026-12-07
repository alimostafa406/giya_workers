-- Reuse existing foreign/special staff classification and dated Sunday settings.
create function private.sunday_attendance_only(p_worker uuid,p_date date) returns boolean
language sql stable security definer set search_path='' as $$
 select exists(select 1 from public.worker_staff_classification where worker_id=p_worker and classification='special_staff')
 and not exists(select 1 from (select private.worker_sunday_settings_for_date(p_worker,p_date) cfg)s
  where coalesce((cfg->>'custom')::boolean,false)
   and (nullif(cfg->>'sunday_fixed_pay','') is not null or coalesce((cfg->>'sunday_transport')::numeric,0)>0));
$$;
revoke all on function private.sunday_attendance_only(uuid,date) from public,anon,authenticated,service_role;
alter function private.sunday_pay_components(uuid,date) rename to sunday_pay_components_before_foreign_scope;
create function private.sunday_pay_components(p_worker uuid,p_date date) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare pay jsonb;
begin
 pay:=private.sunday_pay_components_before_foreign_scope(p_worker,p_date);
 if private.sunday_attendance_only(p_worker,p_date) then
  return pay||jsonb_build_object('base_amount',null,'transport_amount',null,'attendance_only',true);
 end if;
 return pay;
end $$;
revoke all on function private.sunday_pay_components(uuid,date),private.sunday_pay_components_before_foreign_scope(uuid,date) from public,anon,authenticated,service_role;
do $$ declare def text;begin
 def:=pg_get_functiondef('public.admin_get_sunday_payroll(date)'::regprocedure);
 if position('''team_name'',t.name' in def)=0 then raise exception 'Unexpected Sunday report';end if;
 def:=replace(def,'''team_name'',t.name','''staff_classification'',coalesce((select classification from public.worker_staff_classification where worker_id=w.id),''normal''),''team_name'',t.name');
 execute def;
end $$;
notify pgrst,'reload schema';
