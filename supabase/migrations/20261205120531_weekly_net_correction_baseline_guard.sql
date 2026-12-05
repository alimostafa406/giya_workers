do $$ declare def text;begin
 def:=pg_get_functiondef('public.admin_set_weekly_net_correction(uuid,numeric,text,integer,numeric)'::regprocedure);
 def:=replace(def,'net:=l.final_amount-coalesce((l.calculation_snapshot->>''weekly_net_correction_amount'')::numeric,0)+p_amount;',
 'net:=coalesce((l.calculation_snapshot->>''weekly_net_canonical_value'')::numeric,l.final_amount-coalesce((l.calculation_snapshot->>''weekly_net_correction_amount'')::numeric,0))+p_amount;');
 execute def;
end $$;
