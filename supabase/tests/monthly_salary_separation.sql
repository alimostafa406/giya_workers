begin;
do $$
declare w public.workers;c public.worker_payroll_compensation;r public.payroll_rule_set;run_id uuid;run2 uuid;line public.payroll_line;original numeric;currency text;
begin
 select * into w from public.workers where employee_code='23';
 select * into c from public.worker_payroll_compensation where worker_id=w.id and payment_type='monthly' and monthly_payroll_cycle_start_date is not null order by effective_from desc limit 1;
 select * into r from public.payroll_rule_set where is_active order by effective_from desc limit 1;
 insert into public.payroll_run(payment_type,scheduled_payment_date,currency_code,rule_set_id) values('monthly','2026-12-01',c.currency_code,r.id) returning id into run_id;
 line.id:=gen_random_uuid();line.payroll_run_id:=run_id;line.worker_id:=w.id;line.attendance_period_start:='2026-11-01';line.attendance_period_end:='2026-11-30';line.payment_due_date:='2026-12-01';
 line.worker_name_snapshot:=w.full_name;line.payment_type_snapshot:='monthly';line.currency_code_snapshot:=c.currency_code;line.compensation_snapshot:=to_jsonb(c);line.rule_snapshot:=to_jsonb(r);
 line.attendance_summary_snapshot:='{"unresolved_days":0}';
 line.present_days:=24;line.half_days:=0;line.absent_days:=1;line.transport_amount:=0;line.overtime_hours:=0;line.overtime_amount:=0;line.holiday_amount:=0;line.bonus_amount:=0;line.deduction_amount:=0;line.advance_amount:=0;line.manual_adjustment_amount:=0;
 line.base_amount:=round(c.monthly_salary-round(c.monthly_salary/r.monthly_working_day_divisor,2),2);line.final_amount:=line.base_amount;
 line.calculation_snapshot:=jsonb_build_object('monthly_salary_mode','monthly_base_salary_v1','daily_value',round(c.monthly_salary/r.monthly_working_day_divisor,2),'monthly_salary_source',private.monthly_salary_source(w.id,line.attendance_period_start,line.attendance_period_end,r.id));
 perform private.assert_monthly_salary_line(line);
 original:=line.final_amount;line.transport_amount:=1;
 begin perform private.assert_monthly_salary_line(line);raise exception 'Transport allowed';exception when others then if sqlerrm='Transport allowed' then raise;end if;end;
 line.transport_amount:=0;line.overtime_amount:=1;
 begin perform private.assert_monthly_salary_line(line);raise exception 'OT allowed';exception when others then if sqlerrm='OT allowed' then raise;end if;end;
 line.overtime_amount:=0;line.calculation_snapshot:=line.calculation_snapshot||'{"extra_day_amount":25000}';
 begin perform private.assert_monthly_salary_line(line);raise exception 'Double OT allowed';exception when others then if sqlerrm='Double OT allowed' then raise;end if;end;
 line.calculation_snapshot:=line.calculation_snapshot||'{"extra_day_amount":0,"sunday_carry_amount":50000}';
 begin perform private.assert_monthly_salary_line(line);raise exception 'Sunday allowed';exception when others then if sqlerrm='Sunday allowed' then raise;end if;end;
 line.calculation_snapshot:=line.calculation_snapshot||'{"sunday_carry_amount":0,"monthly_salary_source":"stale"}';
 begin perform private.assert_monthly_salary_line(line);raise exception 'Stale evidence allowed';exception when serialization_failure then null;end;
 line.calculation_snapshot:=line.calculation_snapshot||jsonb_build_object('monthly_salary_source',private.monthly_salary_source(w.id,line.attendance_period_start,line.attendance_period_end,r.id));
 insert into public.payroll_line select (jsonb_populate_record(null::public.payroll_line,to_jsonb(line)||jsonb_build_object('created_at',now(),'updated_at',now()))).*;
 update public.payroll_run set status='reviewed' where id=run_id;
 update public.payroll_run set status='finalized' where id=run_id;
 begin update public.payroll_line set final_amount=1 where id=line.id;raise exception 'Finalized salary mutable';exception when others then if sqlerrm='Finalized salary mutable' then raise;end if;end;
 begin insert into public.payroll_run(payment_type,scheduled_payment_date,currency_code,rule_set_id) values('monthly','2026-12-01',c.currency_code,r.id);raise exception 'Duplicate run allowed';exception when unique_violation then null;end;
 insert into public.payroll_run(payment_type,scheduled_payment_date,currency_code,rule_set_id) values('monthly','2027-01-01',c.currency_code,r.id) returning id into run2;
 line.id:=gen_random_uuid();line.payroll_run_id:=run2;
 begin insert into public.payroll_line select (jsonb_populate_record(null::public.payroll_line,to_jsonb(line)||jsonb_build_object('created_at',now(),'updated_at',now()))).*;raise exception 'Overlapping salary allowed';exception when others then if sqlerrm not like 'Overlapping monthly salary%' then raise;end if;end;
 if has_function_privilege('anon','public.admin_get_monthly_salary_sources(uuid,jsonb)','EXECUTE') then raise exception 'Anonymous source read allowed';end if;
end $$;

rollback;
