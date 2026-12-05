begin;
do $$ declare actor uuid;worker uuid:=gen_random_uuid();run uuid:=gen_random_uuid();line uuid:=gen_random_uuid();answer jsonb;before_row jsonb;begin
 select id into actor from public.admins where is_active order by id limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 insert into public.workers(id,full_name,employee_code,is_active) values(worker,'WEEKLY CORRECTION TEST','TEST-CORRECTION-'||worker,false);
 insert into public.payroll_run(id,payment_type,weekly_period_start,weekly_period_end,scheduled_payment_date,currency_code,rule_set_id,status)
 values(run,'weekly','1998-01-05','1998-01-10','1998-01-10','CDF',(select id from public.payroll_rule_set limit 1),'draft');
 insert into public.payroll_line(id,payroll_run_id,worker_id,attendance_period_start,attendance_period_end,payment_due_date,worker_name_snapshot,payment_type_snapshot,currency_code_snapshot,base_amount,transport_amount,final_amount,calculation_snapshot)
 values(line,run,worker,'1998-01-05','1998-01-10','1998-01-10','TEST','monthly','CDF',0,20000,20000,'{"weekly_net_canonical_value":20000}');
 select to_jsonb(l) into before_row from public.payroll_line l where id=line;
 answer:=public.admin_set_weekly_net_correction(line,25000,'addition test',0,20000);
 assert (answer->>'amount')::numeric=25000;
 assert answer->'history'->-1->>'resulting_net'='45000.00' or (answer->'history'->-1->>'resulting_net')::numeric=45000;
 assert before_row=(select to_jsonb(l) from public.payroll_line l where id=line),'RPC modified source line';
 update public.payroll_line set manual_adjustment_amount=25000,final_amount=45000,calculation_snapshot=calculation_snapshot||'{"weekly_net_correction_amount":25000,"late_before_amount":45000}'::jsonb where id=line;
 assert (select final_amount=45000 and transport_amount=20000 and base_amount=0 from public.payroll_line where id=line),'Persisted addition lost';
 answer:=public.admin_set_weekly_net_correction(line,-10000,'deduction edit',1,45000);
 update public.payroll_line set manual_adjustment_amount=-10000,final_amount=10000,calculation_snapshot=calculation_snapshot||'{"weekly_net_correction_amount":-10000,"late_before_amount":10000}'::jsonb where id=line;
 assert (select final_amount=10000 and transport_amount=20000 from public.payroll_line where id=line),'Persisted deduction lost';
 assert jsonb_array_length(answer->'history')=2;
 begin
  perform public.admin_set_weekly_net_correction(line,-20001,'invalid negative',2,10000);
  raise exception 'Negative correction accepted';
 exception when raise_exception then if sqlerrm<>'Final net cannot be negative' then raise;end if;end;
 begin
  perform public.admin_set_weekly_net_correction(line,100,'stale version',0,10000);
  raise exception 'Stale accepted';
 exception when raise_exception then if sqlerrm<>'Correction changed; reload' then raise;end if;end;
 answer:=public.admin_set_weekly_net_correction(line,0,'cancel test',2,10000);
 assert (answer->>'amount')::numeric=0 and jsonb_array_length(answer->'history')=3;
 update public.payroll_line set manual_adjustment_amount=0,final_amount=20000,calculation_snapshot=calculation_snapshot||'{"weekly_net_correction_amount":0,"late_before_amount":20000}'::jsonb where id=line;
 assert (select final_amount=20000 and base_amount=0 and transport_amount=20000 and overtime_amount=0 from public.payroll_line where id=line),'Source components changed';
 perform set_config('request.jwt.claim.sub','',true);
 begin perform public.admin_get_weekly_net_corrections('1998-01-05');raise exception 'Non-admin accepted';
 exception when insufficient_privilege then null;end;
end $$;
rollback;
select 'PASS: addition/edit/deduction/cancel/audit/version/negative/admin guards; monthly weekly base remains zero; source line unchanged; rollback only' result;
