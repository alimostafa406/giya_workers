import {expect,it} from 'vitest'
import {buildWorkerPayrollSettingsSavePlan,currentPayrollCompensation} from './payrollSettings'
import {calculateWeeklyPayoutLine} from './weeklyPayoutLines'
const today='2026-12-05'
const term={payment_type:'monthly',effective_from:'2026-09-11',monthly_salary:750000,monthly_payroll_cycle_start_date:'2026-09-01',currency_code:'CDF',daily_transport_allowance:30000,overtime_rate_per_hour:3500}
const worker={id:'ilunga-reference',employee_code:'141',payment_type:'monthly',monthly_salary:750000,payroll_compensation:term,payroll_compensation_terms:[term]}
it.each(['daily_transport_allowance','overtime_rate_per_hour'])('ILUNGA reference: %s edit preserves salary/cycle despite a synthetic zero',field=>{
 const values={payment_type:'monthly',currency_code:'CDF',monthly_salary:0,monthly_payroll_cycle_start_date:'',monthly_salary_edited:false,monthly_cycle_edited:false,daily_transport_allowance:30000,overtime_rate_per_hour:3500,[field]:40000}
 const before=JSON.stringify(worker)
 const plan=buildWorkerPayrollSettingsSavePlan(worker,values,today)
 expect(plan.compensationPayload.monthly_salary).toBe(750000)
 expect(plan.compensationPayload.monthly_payroll_cycle_start_date).toBe('2026-09-01')
 expect(plan.profilePayload.monthly_salary).toBe(750000)
 expect(JSON.stringify(worker)).toBe(before)
})
it('preserves genuine canonical zero and does not invent a salary from an older positive term',()=>{
 const zero={...term,effective_from:'2026-11-21',monthly_salary:0,monthly_payroll_cycle_start_date:null}
 const w={...worker,monthly_salary:0,payroll_compensation:zero,payroll_compensation_terms:[term,zero]}
 expect(currentPayrollCompensation(w,today)).toBe(zero)
 const plan=buildWorkerPayrollSettingsSavePlan(w,{payment_type:'monthly',currency_code:'CDF',daily_transport_allowance:35000},today)
 expect(plan.compensationPayload.monthly_salary).toBe(0)
 expect(plan.compensationPayload.monthly_payroll_cycle_start_date).toBeNull()
})
it('explicit salary and cycle edits remain supported; missing salary stays null',()=>{
 const plan=buildWorkerPayrollSettingsSavePlan(worker,{payment_type:'monthly',currency_code:'CDF',monthly_salary:800000,monthly_salary_edited:true,monthly_cycle_edited:true,monthly_payroll_cycle_start_date:'2026-10-01'},today)
 expect(plan.compensationPayload.monthly_salary).toBe(800000)
 expect(plan.compensationPayload.monthly_payroll_cycle_start_date).toBe('2026-10-01')
 expect(buildWorkerPayrollSettingsSavePlan({id:'missing',payment_type:'monthly'},{payment_type:'monthly',currency_code:'CDF',daily_transport_allowance:20000},today).compensationPayload.monthly_salary).toBeNull()
})
it('weekly settings and monthly zero weekly payout remain unchanged',()=>{
 expect(buildWorkerPayrollSettingsSavePlan({id:'w',payment_type:'weekly'},{payment_type:'weekly',currency_code:'CDF',daily_rate:17500},today).compensationPayload.daily_rate).toBe(17500)
 const line=calculateWeeklyPayoutLine({workers:[worker],attendance:[],rules:{}},'2026-12-01',worker)
 expect(line.term.monthly_salary).toBe(0)
 expect(line.attendanceWage).toBe(0)
 expect(worker.payroll_compensation.monthly_salary).toBe(750000)
})
