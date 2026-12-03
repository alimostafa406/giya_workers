import {monthlyCycle} from '../utils/payrollCalculations'
import {getSupabaseClient} from '../lib/supabase'
import {getPayrollSettingsWorkersRequest} from './payrollSettingsApi'
import {getAttendanceRowsRequest} from './attendanceApi'
import {getPayrollOutsideWork} from './payrollOutsideWorkApi'
export async function getMonthlySalarySetup(){
 const client=getSupabaseClient()
 const [workers,rules]=await Promise.all([getPayrollSettingsWorkersRequest(),client.from('payroll_rule_set').select('*').eq('is_active',true).order('effective_from',{ascending:false}).limit(1).maybeSingle()])
 if(rules.error)throw rules.error
 return {workers:workers.data,rules:rules.data}
}
async function attendanceFor(group){
 const rows=[]
 for(let offset=0;;offset+=500){
  const result=await getAttendanceRowsRequest({date_from:group.start,date_to:group.end,worker_ids:group.workers.map(w=>w.id),range_from:offset,range_to:offset+499})
  rows.push(...result.data);if(result.data.length<500)return rows
 }
}
export async function getMonthlySalaryPeriod(setup,group){
 const client=getSupabaseClient()
 const [attendance,outside,runs,sources]=await Promise.all([attendanceFor(group),getPayrollOutsideWork(group.start,group.end),
  client.from('payroll_run').select('*').eq('payment_type','monthly').eq('scheduled_payment_date',group.due).eq('currency_code',group.currency),
  client.rpc('admin_get_monthly_salary_sources',{p_rule:setup.rules.id,p_periods:group.workers.map(w=>{const c=monthlyCycle(w.payroll_compensation.monthly_payroll_cycle_start_date,group.reference);return {worker_id:w.id,start:c.start,end:c.end}})})])
 if(runs.error)throw runs.error;if(sources.error)throw sources.error
 const ids=runs.data.map(r=>r.id),result=ids.length?await client.from('payroll_line').select('*').in('payroll_run_id',ids):{data:[]}
 if(result.error)throw result.error
 return {...setup,attendance,outsideWorkMovements:outside,runs:runs.data,payrollLines:result.data,salarySources:sources.data}
}
