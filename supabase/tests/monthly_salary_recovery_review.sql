-- Synthetic worker only; all setup, decisions and corrective terms rolled back.
begin;
do $test$
declare w uuid:=gen_random_uuid();actor uuid;c jsonb;new_id uuid;n int;blocked boolean:=false;
begin
 select id into actor from public.admins where is_active limit 1;
 perform set_config('request.jwt.claim.sub',actor::text,true);
 insert into public.workers(id,full_name,employee_code,is_active) values(w,'RECOVERY TEST ONLY','TEST-RECOVERY-'||w::text,false);
 insert into public.worker_payroll_profile(worker_id,payment_type,monthly_salary) values(w,'monthly',0)
 on conflict(worker_id) do update set payment_type='monthly',monthly_salary=0;
 insert into public.worker_payroll_compensation(worker_id,payment_type,effective_from,currency_code,monthly_salary,monthly_payroll_cycle_start_date,daily_transport_allowance,overtime_rate_per_hour)
 values(w,'monthly',current_date-60,'CDF',750000,current_date-60,100000,3000),
       (w,'monthly',current_date-20,'CDF',0,null,30000,3500);
 c:=private.monthly_salary_recovery_candidate(w);
 if c->>'classification'<>'likely' or (c->>'suggested_salary')::numeric<>750000 then raise exception 'Candidate mismatch';end if;
 begin perform public.admin_decide_monthly_salary_recovery(w,'restored',c->>'fingerprint',0,true,false);
 exception when others then if sqlerrm like '%Explicit confirmation%' then blocked:=true;else raise;end if;end;
 if not blocked then raise exception 'Confirmation missing';end if;
 perform public.admin_decide_monthly_salary_recovery(w,'deferred',c->>'fingerprint',0,false,false);
 if (select count(*) from public.worker_payroll_compensation where worker_id=w)<>2 then raise exception 'Deferral changed salary';end if;
 perform public.admin_decide_monthly_salary_recovery(w,'restored',c->>'fingerprint',1,true,true);
 select new_term_id into new_id from private.monthly_salary_recovery_review where worker_id=w;
 if not exists(select 1 from public.worker_payroll_compensation where id=new_id and monthly_salary=750000 and daily_transport_allowance=30000 and overtime_rate_per_hour=3500 and monthly_payroll_cycle_start_date=current_date-60 and effective_from>=current_date) then raise exception 'Corrective term mismatch';end if;
 if not exists(select 1 from public.worker_payroll_compensation where worker_id=w and monthly_salary=0) then raise exception 'Zero history lost';end if;
 if jsonb_array_length((select history from private.monthly_salary_recovery_review where worker_id=w))<>2 then raise exception 'Audit missing';end if;
 blocked:=false;
 begin perform public.admin_decide_monthly_salary_recovery(w,'restored',c->>'fingerprint',2,true,true);
 exception when others then if sqlerrm like '%already recorded%' then blocked:=true;else raise;end if;end;
 if not blocked then raise exception 'Duplicate recovery allowed';end if;
 perform set_config('request.jwt.claim.sub','',true);
 begin perform public.admin_get_monthly_salary_recovery();raise exception 'Non-admin allowed';exception when insufficient_privilege then null;end;
end $test$;
rollback;
select 'PASS: synthetic fixture only; confirmation, deferral, corrective term, preserved transport/OT/history, audit, duplicate/non-admin protection; all rolled back' result;
