import {calculatePayrollLine,datesForRange,monthlyCycle,monthlyDailyValue,currentBusinessDate} from './payrollCalculations.js'
export const monthlySalaryMode='monthly_base_salary_v1'
export const monthlySalaryWorkers=data=>(data?.workers||[]).filter(w=>w.payment_type==='monthly')
export function monthlySalaryGroups(data,reference=currentBusinessDate()){
 const groups=new Map(),incomplete=[]
 for(const worker of monthlySalaryWorkers(data)){
  const term=worker.payroll_compensation,cycle=monthlyCycle(term?.monthly_payroll_cycle_start_date,reference)
  if(!cycle||!term?.currency_code||monthlyDailyValue(term.monthly_salary,data.rules?.monthly_working_day_divisor)==null){incomplete.push(worker);continue}
  const key=cycle.due+'|'+term.currency_code
  if(!groups.has(key))groups.set(key,{key,...cycle,reference,currency:term.currency_code,workers:[]})
  groups.get(key).start=groups.get(key).start<cycle.start?groups.get(key).start:cycle.start
  groups.get(key).workers.push(worker)
 }
 return {groups:[...groups.values()],incomplete}
}
const meta=row=>{try{return typeof row?.biometric_sync_metadata==='string'?JSON.parse(row.biometric_sync_metadata):row?.biometric_sync_metadata||{}}catch{return {}}}
export const medicalDay=row=>meta(row).supervisor_morning_review?.choice==='M'||meta(row).supervisor_morning_review?.reason==='medical'||['medical','Medical (supervisor morning review)'].includes(row?.note)
export function monthlySalaryLines(data,group,businessDate=currentBusinessDate()){
 if(!group)return []
 const rows=new Map((data.attendance||[]).map(a=>[a.worker_id+'|'+a.attendance_date,a]))
 return group.workers.map(worker=>{
  const original=worker.payroll_compensation
  const term={...original,daily_rate:0,daily_transport_allowance:0,overtime_rate_per_hour:0,overtime_start_time:null}
  const cycle=monthlyCycle(original.monthly_payroll_cycle_start_date,group.reference||group.start)
  const dates=datesForRange(cycle.start,cycle.end).filter(d=>new Date(d+'T12:00:00Z').getUTCDay()!==0&&(!worker.operational_start_date||d>=worker.operational_start_date))
  const evidence=new Map(rows),outside=new Set(),conflicts=new Set()
  for(const movement of data.outsideWorkMovements||[]){
   if(movement.status!=='final'||!dates.includes(movement.work_date))continue
   if(String(movement.foreman_worker_id)!==String(worker.id)&&!(movement.outside_work_movement_workers||[]).some(p=>String(p.worker_id)===String(worker.id)))continue
   const key=worker.id+'|'+movement.work_date,row=evidence.get(key)
   outside.add(movement.work_date)
   if(row?.manual_override===true&&row.status==='absent'){conflicts.add(movement.work_date);continue}
   if(!row?.manual_override)evidence.set(key,{...row,worker_id:worker.id,attendance_date:movement.work_date,status:'present',attendance_day_fraction:1,attendance_source:'outside_work',manual_override:false})
  }
  const line=calculatePayrollLine({worker,term,dates,attendanceByDate:evidence,rules:data.rules,holidayDates:new Set((data.holidays||[]).map(h=>h.holiday_date)),paymentType:'monthly',futureDatesAreNeutral:true,businessDate})
  const missing=line.details.filter(d=>d.date<businessDate&&!d.row).length
  return {...line,cycle,monthlySalaryOnly:true,monthlySalarySource:data.salarySources?.[worker.id]||null,medicalDays:line.details.filter(d=>medicalDay(d.row)).length,outsideDays:outside.size,
   unresolvedDays:line.unresolvedDays+missing+conflicts.size,configurationConflict:conflicts.size>0,
   overtimeHours:0,overtimeAmount:0,transportAmount:0,holidayAmount:0,bonusAmount:0,deductionAmount:0,advanceAmount:0,manualAdjustmentAmount:0,
   grossSalary:line.monthlySalary,monthlyDeductions:line.absenceDeduction+line.halfDayDeduction,
   finalAmount:line.baseAmount,details:line.details.map(d=>({...d,medical:medicalDay(d.row),outsideWork:outside.has(d.date),conflict:conflicts.has(d.date),
    salaryDeduction:d.status==='absent'?line.dailyValue:['half_day','late'].includes(d.status)?Math.round(line.dailyValue*(1-(d.status==='late'&&(Number(d.row?.attendance_day_fraction)===1||d.row?.check_out)?1:Number(data.rules?.half_day_multiplier??.5)))*100)/100:0}))}
 })
}
export function storedMonthlySalaryLines(data,run){
 return (data.payrollLines||[]).filter(l=>l.payroll_run_id===run?.id).map(l=>{
  const c=l.calculation_snapshot||{},s=l.attendance_summary_snapshot||{}
  return {worker:{...(data.workers||[]).find(w=>w.id===l.worker_id),...s.worker_identity_snapshot,id:l.worker_id,full_name:l.worker_name_snapshot},currency:l.currency_code_snapshot,term:l.compensation_snapshot,cycle:{start:l.attendance_period_start,end:l.attendance_period_end,due:l.payment_due_date},
   monthlySalaryOnly:c.monthly_salary_mode===monthlySalaryMode,monthlySalary:Number(l.compensation_snapshot?.monthly_salary||0),grossSalary:Number(l.compensation_snapshot?.monthly_salary||0),dailyValue:Number(c.daily_value||0),
   presentDays:Number(l.present_days),halfDays:Number(l.half_days),absentDays:Number(l.absent_days),medicalDays:Number(c.monthly_medical_days||0),outsideDays:Number(c.monthly_outside_days||0),monthlyDeductions:Number(c.absence_deduction||0)+Number(c.half_day_deduction||0),
   finalAmount:Number(l.final_amount),details:s.monthly_salary_days||[],unresolvedDays:Number(s.unresolved_days||0)}
 })
}
