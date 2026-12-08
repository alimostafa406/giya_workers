-- Review classification stays on the outer DTO, not in the immutable payable snapshot.
-- Keep the read model byte-for-byte compatible with private.extra_day_payroll_sources.
do $patch$
declare def text;name text;needle text;replacement text;alias text;
begin
 foreach name in array array['private.extra_day_reviews_before_manual(date,date)'] loop
 alias:=case when name like 'private.%' then 's' else 'r' end;
 def:=pg_get_functiondef(name::regprocedure);
 needle:='then jsonb_build_object(''source_type'',private.full_extra_day_source_type('||alias||'.rule_snapshot),''rule_id'','||alias||'.rule_id';
 replacement:='then jsonb_build_object(''rule_id'','||alias||'.rule_id';
 if position(needle in def)=0 then raise exception 'Unexpected full-day payroll source projection: %',name;end if;
 execute replace(def,needle,replacement);
 end loop;
end $patch$;
notify pgrst,'reload schema';
