do $patch$ declare def text; begin
 def:=pg_get_functiondef('public.admin_decide_extra_day(jsonb)'::regprocedure);
 if position('if not (src->>''qualified'')::boolean' in def)=0 then raise exception 'Unexpected full-day writer';end if;
 def:=replace(def,'if not (src->>''qualified'')::boolean',
 'if coalesce((src->>''daily_wage'')::numeric,0)<=0 or nullif(btrim(src->>''currency''),'''') is null then raise exception ''Positive canonical daily wage and currency required'';end if;
     if not (src->>''qualified'')::boolean');
 execute def;
end $patch$;
notify pgrst,'reload schema';
