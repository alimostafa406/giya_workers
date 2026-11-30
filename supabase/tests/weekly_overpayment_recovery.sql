begin;
do $$
declare wid uuid; rid uuid; run1 uuid; run2 uuid; rule uuid; l1 uuid; l2 uuid; x public.payroll_line;
begin
 select id into wid from public.workers where employee_code='14' and upper(full_name)='PAUL';
 select id into rid from public.payroll_overpayment_recovery where worker_id=wid;
 select id into rule from public.payroll_rule_set where is_active order by effective_from desc limit 1;
 insert into public.payroll_run(payment_type,weekly_period_start,weekly_period_end,scheduled_payment_date,currency_code,rule_set_id)
 values('weekly','2026-12-14','2026-12-19','2026-12-19','CDF',rule) returning id into run1;
 insert into public.payroll_line(payroll_run_id,worker_id,attendance_period_start,attendance_period_end,payment_due_date,worker_name_snapshot,payment_type_snapshot,currency_code_snapshot,base_amount,final_amount)
 values(run1,wid,'2026-12-14','2026-12-19','2026-12-19','PAUL','weekly','CDF',20000,20000) returning * into x;
 l1:=x.id;
 if x.final_amount<>0 or x.deduction_amount<>20000 or (x.calculation_snapshot->>'recovery_amount')::numeric<>20000 then raise exception 'Partial recovery failed';end if;
 update public.payroll_line set final_amount=final_amount where id=l1 returning * into x;
 if x.final_amount<>0 or x.deduction_amount<>20000 then raise exception 'Draft refresh double deducted';end if;
 if (select remaining_amount from public.payroll_overpayment_recovery where id=rid)<>29000 then raise exception 'Draft consumed balance';end if;
 insert into public.payroll_run(payment_type,weekly_period_start,weekly_period_end,scheduled_payment_date,currency_code,rule_set_id)
 values('weekly','2026-12-21','2026-12-26','2026-12-26','CDF',rule) returning id into run2;
 insert into public.payroll_line(payroll_run_id,worker_id,attendance_period_start,attendance_period_end,payment_due_date,worker_name_snapshot,payment_type_snapshot,currency_code_snapshot,base_amount,final_amount)
 values(run2,wid,'2026-12-21','2026-12-26','2026-12-26','PAUL','weekly','CDF',10000,10000) returning * into x;
 l2:=x.id;
 if x.final_amount<>1000 or x.deduction_amount<>9000 then raise exception 'Concurrent reservation exceeded debt';end if;
 update public.payroll_run set status='reviewed' where id=run1;
 update public.payroll_run set status='finalized' where id=run1;
 update public.payroll_run set status='paid',paid_at=now() where id=run1;
 if (select remaining_amount from public.payroll_overpayment_recovery where id=rid)<>9000 then raise exception 'Paid partial carry failed';end if;
 update public.payroll_run set status='reviewed' where id=run2;
 update public.payroll_run set status='finalized' where id=run2;
 update public.payroll_run set status='paid',paid_at=now() where id=run2;
 if (select remaining_amount from public.payroll_overpayment_recovery where id=rid)<>0 then raise exception 'Remaining carry not cleared';end if;
 if (select sum(amount) from public.payroll_recovery_audit where recovery_id=rid and action='deducted')<>29000 then raise exception 'Paid twice';end if;
 begin update public.payroll_line set final_amount=1 where id=l1;raise exception 'Paid line mutation unexpectedly allowed';exception when others then if sqlerrm='Paid line mutation unexpectedly allowed' then raise;end if;end;
end $$;

rollback;
