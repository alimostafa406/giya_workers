-- Missing compensation must block approval/payment, not pending workflow routing.
do $patch$ declare def text; begin
 def:=pg_get_functiondef('public.admin_transfer_biometric_to_extra_day(date,jsonb)'::regprocedure);
 if position('or src->>''configuration_error'' is not null' in def)=0 then raise exception 'Unexpected transfer definition';end if;
 def:=replace(def,' or src->>''configuration_error'' is not null','');
 def:=replace(def,'Valid pending biometric evidence and daily wage required','Valid pending biometric evidence required');
 execute def;
end $patch$;
notify pgrst,'reload schema';
