-- Authorized 2026-12-05 recovery. Fail closed if reviewed compensation changed.
begin;
set local lock_timeout='10s';
set local statement_timeout='120s';
create temporary table recovery_authorized(worker_id uuid primary key,fingerprint text,prior_term_id uuid) on commit drop;
insert into recovery_authorized values ('67dc67f9-4d87-495f-be36-c48f0a0e3fd7'::uuid,'a12369adabd03b5a1e827be22f275fb6','0ed4bd97-a368-4583-ae92-df7bfa047758'::uuid),
('310f26b1-2d75-41db-9972-05951e3dc7e6'::uuid,'c3743fd42fbbaa5f32b88678453c14fd','429a6a43-0cf6-44e3-a453-673983c20868'::uuid),
('45728226-a388-4891-907d-d0969d086833'::uuid,'b69eaac99ff3ddce3149f98bf01e1f7d','a3790c86-d06a-486a-99b8-e06d6dc1e1a7'::uuid),
('3dab5805-d1d3-438f-bd98-231698b36c34'::uuid,'aa9713bdc05d81dc224bc4df72d794c7','4e62ad03-aea3-4db3-b4b2-3e52f1b1e7a6'::uuid),
('b3cb0727-640c-4fdb-b9c1-fd5b9dd5d488'::uuid,'5d7fed1632acdb7dd41fecc12778edf4','2f894d9a-d9a2-4528-a35b-67332b3be08f'::uuid),
('f40f6ad4-9152-454b-a270-17e29777be99'::uuid,'ed8de344d78b0b0f7841bee478689371','8685357a-4f6d-48da-8b60-80d9fbdb619f'::uuid),
('cc4b0692-05ff-4d78-8546-da3fc0301ab5'::uuid,'51dccb9bddc7d9a5f90dd6e2e9e46061','329a1f53-fef7-44f2-b22a-27f80224e835'::uuid),
('51e92b98-f7fc-4a0f-860d-1556b8383585'::uuid,'50d5163c4d65417bf1373c32614120f2','9fb1dfd8-cafb-4e1b-8b1b-8ffa1280700c'::uuid),
('5f1d8bcb-9547-41f1-a11d-2d71a7baff24'::uuid,'955f89206bba3d5f8aedd9044b07f515','8d610a86-1d6e-4f96-9fa6-cecec5ab6dc0'::uuid),
('089ea5af-2f35-4d99-a94b-991c8b6ff355'::uuid,'d7a81050f200fa02d15da07ae2bf189a','312ecbd8-1a0b-47ce-ad14-d5236f6725f8'::uuid),
('884d7a64-651c-49e6-a97d-ac62816daccd'::uuid,'e441ad47ae1d92d72d89eea3e3717b1b','4c507e43-c84f-4fd4-b86c-ad2db2a666c4'::uuid),
('ba215db0-5be6-4154-b34c-8d1d578f7219'::uuid,'b60a60eee99cec3a9752765e246957a3','0afbd341-3e5a-41f8-8c7f-a8a0e19d7186'::uuid),
('b64c71d6-0f5f-40a4-9dbb-7ec758faf17f'::uuid,'315a29ecb529f2dcc64cfcfbcae5d05c','82f6c1d6-6a6c-4be6-a1a7-1c1382198b7f'::uuid),
('dfba1956-b0ec-4b81-afc7-f13d55f805d0'::uuid,'0565c421804495b343c02b077261bfe3','fab7f288-06a8-41d5-81a7-323e1d220f0a'::uuid),
('e292790e-c957-413d-b68c-21fae3cda6fb'::uuid,'cd3918e10dfee8fcd4b5474543273e2e','a9efc7f5-1dac-4ca7-8fd3-a1fc29e709b4'::uuid),
('284336c1-6cee-42b0-b038-6872f9d5ac65'::uuid,'02f8d28e8c4b710a8c2fbd6b0e80cfc5','a11b8e56-cbcf-4944-bb21-1d86963227f7'::uuid),
('93c562b5-e9cc-45bc-935d-6acb0f27020e'::uuid,'be78868eaf6916e5ffea9dccd1aa0ebb','735a6942-df5e-444a-8dc7-d9cac57236ab'::uuid),
('4c29a195-26d4-4c7e-930e-0c7c14b49e86'::uuid,'6489333f5c672dd197538ea51c3b8447','5132d7e9-09fa-434d-bd91-24a042c0d73a'::uuid),
('d8be4ecf-b1eb-461b-95fb-c045b970afb5'::uuid,'19e50b48f52673591be0af5cff182d9a','276221d2-bb45-44cf-9e07-306c512c6fb8'::uuid),
('24d9d114-a90e-40de-a618-923fbcda6b33'::uuid,'6b0ed1c0a814bc70a1c8746c3c954cb5','cd4d13a2-68b9-4dbd-8629-d4daa55ff1fe'::uuid),
('8e133c89-039e-4e70-a534-5c6d4e3aca67'::uuid,'1dea3a855256f340eeda07226ce3097e','267fe3ae-3c4b-492d-9cb5-63d353718651'::uuid),
('07f84513-6e7f-4cb0-a5b2-347e3bcc1235'::uuid,'ffde938e0291443d2d77ef7b904f484b','9eabc995-8a18-441d-9f42-7fa094b5cc20'::uuid),
('7d6c90db-0eb8-497f-9cec-d5ee40431990'::uuid,'eb928b044ad5ce2668dc5a1b76062a76','32f0ddc1-108b-47da-b92a-1196dbaf65d0'::uuid),
('52d3eec3-8afb-4598-ba61-09b11783ad2c'::uuid,'f8f764c41eced7dba0a3267a5761f0c6','b4491ae7-b318-4010-98ee-16d2b7ad607e'::uuid),
('10bcfc4d-05df-4b67-8fef-0d35f5c9853d'::uuid,'58a46e9230b8059acb8597a989b0130e','e0d86c3a-0a44-458b-b166-d7dc9758f6c3'::uuid),
('f24515a5-a753-4353-aa13-9040c49aee37'::uuid,'d933af0722f404075b20aa46d118fcc7','22f0c2aa-d2ba-4a17-8dc1-6590eb9ce67c'::uuid),
('01b2f179-a17d-42e4-9603-5646b44f80d9'::uuid,'1f3b1e1f2f06611b11fdfd4979b80f77','3d603a2e-8054-423e-ad8f-72decac86745'::uuid),
('269dc8d2-9708-4dda-88c6-645de98e71f3'::uuid,'c8ec657b0e4aac643bd40eed43d34b69','8821c477-9c60-40e9-ae08-06a7b67de44e'::uuid),
('62dd3a35-b19c-463f-b9d1-32855b7bb055'::uuid,'e15bb226271c39fcb0384f557431fddd','b317b1f6-26e4-430b-8e7c-71a8540e62a1'::uuid),
('264859e5-58b9-4047-9002-0432d4d24d16'::uuid,'079a4698c2bcc7eb7f9b9fd497826834','4a3c56fe-a7e9-4798-a2e8-1bc03b396714'::uuid),
('9d04ff5f-d23c-46e0-bdd3-58759de5902a'::uuid,'7d1183912a094110cf7a5a1e16355eba','b118bd7e-1e16-4a0a-8ae4-aa0de287172c'::uuid),
('ca209e67-f638-4635-9d81-dc3976cc7472'::uuid,'38c781f94716f7a5ca7c54262c1b8e5c','318d7e83-624e-4205-9bb4-79ec7dc1f5c0'::uuid),
('749c84fb-2bda-4d8f-a082-d7fc24c2da0b'::uuid,'39751a9fa0ce4988bf4455365b1ac6dd','e4b799ac-a4e8-49b2-8a22-d2cef6fa6789'::uuid),
('bb13c0bc-b396-4a93-b88f-3b1a4338835e'::uuid,'dcca1fae5f0a010fb991f52d46d73c7c','22d36ed1-1c30-45ff-9029-d72270901ed8'::uuid),
('879f47e5-2705-4ec5-92c1-191ad75bf7f6'::uuid,'c35ebc054799a3046d0d047792b5ff5d','53b0ff43-61ac-434a-a68c-c008ea6e17e2'::uuid),
('f7f2e37c-721f-43f2-b04e-dbe9957fb15a'::uuid,'a5480a443f5da23ef85cfdd14d36e2e5','9e6e6309-b611-49c9-97aa-87615ffdb51e'::uuid);
create temporary table recovery_checks(name text primary key,digest text) on commit drop;
do $audit$
declare item record;c jsonb;before_source jsonb;after_source jsonb;entry jsonb;expected text;actual text;query text;
begin
 perform set_config('request.jwt.claim.sub','fbf1dedc-2c5f-49f9-981f-65250179520c',true);
 perform set_config('request.jwt.claims','{"sub":"fbf1dedc-2c5f-49f9-981f-65250179520c","role":"authenticated"}',true);
 perform private.extra_day_require_admin();
 lock table public.worker_payroll_compensation,public.worker_payroll_profile in share row exclusive mode;
 lock table public.payroll_run in share mode;
 -- Hash immutable history, unrelated workers, saved payroll and Sunday records.
 for item in select * from (values
 ('historical_terms','select * from public.worker_payroll_compensation'),
 ('unrelated_profiles','select * from public.worker_payroll_profile where worker_id not in(select worker_id from recovery_authorized)'),
 ('payroll_lines','select * from public.payroll_line'),
 ('payroll_runs','select * from public.payroll_run'),
 ('sunday_payments','select * from public.worker_sunday_payment'),
 ('approved_extra_days','select * from public.extra_day_overtime_review where decision=''approved''')
 ) as s(name,q) loop
  query:='select md5(coalesce(string_agg(v,'''' order by v),'''')) from (select to_jsonb(t)::text v from ('||item.q||') t) h';
  execute query into actual;
  insert into recovery_checks values(item.name,actual);
 end loop;
 -- Validate every reviewed candidate BEFORE creating any term.
 for item in select * from recovery_authorized loop
  c:=private.monthly_salary_recovery_candidate(item.worker_id);
  if c->>'fingerprint' is distinct from item.fingerprint or not coalesce((c->>'can_restore')::boolean,false)
   or c->'prior_term'->>'id' is distinct from item.prior_term_id::text
   or c->'prior_term'->>'worker_id' is distinct from item.worker_id::text
   or c->'profile'->>'payment_type'<>'monthly'
   or c->'current_term'->>'monthly_payroll_cycle_start_date' is not null
   or c->'prior_term'->>'monthly_payroll_cycle_start_date' is null then
   raise exception 'Reviewed recovery changed: %',item.worker_id;
  end if;
 end loop;
 for item in select * from recovery_authorized loop
  entry:=public.admin_decide_monthly_salary_recovery(item.worker_id,'restored',item.fingerprint,0,true,true);
 end loop;
 -- Refresh only wage fields in open pending sources, with explicit history.
 for item in select r.* from public.extra_day_overtime_review r join recovery_authorized a using(worker_id)
  where r.decision='pending' and not private.extra_day_locked(r.worker_id,r.work_date) for update of r loop
  before_source:=item.source_snapshot;
  after_source:=private.extra_day_source(item.rule_snapshot,item.worker_id,item.work_date);
  if (before_source-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error'])
    =(after_source-array['fingerprint','daily_wage','proposed_premium','currency','configuration_error'])
    and before_source is distinct from after_source then
   update public.extra_day_overtime_review set source_snapshot=after_source,source_fingerprint=after_source->>'fingerprint',
    version=version+1,history=coalesce(history,'[]'::jsonb)||jsonb_build_array(jsonb_build_object(
     'action','authorized_monthly_salary_recovery_wage_refresh','actor',auth.uid(),'timestamp',now(),
     'reason','Historical monthly salary recovery after weekly-payroll zero persistence bug.',
     'previous_source',before_source,'new_source',after_source))
   where rule_id=item.rule_id and worker_id=item.worker_id and work_date=item.work_date;
  end if;
 end loop;
 if (select count(*) from private.monthly_salary_recovery_review r join recovery_authorized a using(worker_id) where decision='restored')<>36 then
  raise exception 'Unexpected recovery count';
 end if;
 if exists(select 1 from private.monthly_salary_recovery_review r join recovery_authorized a using(worker_id)
  join public.worker_payroll_compensation n on n.id=r.new_term_id
  where n.monthly_salary<>(r.snapshot->'prior_term'->>'monthly_salary')::numeric
   or (to_jsonb(n)-array['id','effective_from','created_at','updated_at','monthly_salary','monthly_payroll_cycle_start_date'])
    is distinct from ((r.snapshot->'current_term')-array['id','effective_from','created_at','updated_at','monthly_salary','monthly_payroll_cycle_start_date'])
   or r.history->-1->>'reason'<>'Historical monthly salary recovery after weekly-payroll zero persistence bug.') then
  raise exception 'Recovery amount, copied settings or audit mismatch';
 end if;
 for item in select * from (values
 ('historical_terms','select * from public.worker_payroll_compensation where id not in(select new_term_id from private.monthly_salary_recovery_review r join recovery_authorized a using(worker_id))'),
 ('unrelated_profiles','select * from public.worker_payroll_profile where worker_id not in(select worker_id from recovery_authorized)'),
 ('payroll_lines','select * from public.payroll_line'),
 ('payroll_runs','select * from public.payroll_run'),
 ('sunday_payments','select * from public.worker_sunday_payment'),
 ('approved_extra_days','select * from public.extra_day_overtime_review where decision=''approved''')
 ) as s(name,q) loop
  query:='select md5(coalesce(string_agg(v,'''' order by v),'''')) from (select to_jsonb(t)::text v from ('||item.q||') t) h';
  execute query into actual;
  select digest into expected from recovery_checks where name=item.name;
  if actual is distinct from expected then raise exception 'Protected data changed: %',item.name;end if;
 end loop;
end $audit$;
select r.worker_id,r.new_term_id,c.monthly_salary,c.effective_from,c.monthly_payroll_cycle_start_date
 from private.monthly_salary_recovery_review r join recovery_authorized a using(worker_id)
 join public.worker_payroll_compensation c on c.id=r.new_term_id;
commit;
