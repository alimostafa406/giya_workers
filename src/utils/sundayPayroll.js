import {isSpecialStaffWorker} from './workerTeamEligibility'
import { currentBusinessDate, monthlyDailyValue, sundayBefore } from './payrollCalculations'
import { applyManualWeeklyOvertime } from './weeklyManualOvertime'
import { weeklyPayrollOvertimeForDetail } from './weeklyPayrollOvertime'
import { biometricReviewRows } from './biometricOvertimeReview'

export const isSundayDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value || '')
  && new Date(`${value}T12:00:00`).getDay() === 0
export function latestSunday(today = currentBusinessDate()) {
  const date = new Date(`${today}T12:00:00`)
  date.setDate(date.getDate() - date.getDay())
  return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`
}
export function sundayReportRows(data, date, today = currentBusinessDate()) {
  if (!isSundayDate(date) || data?.date !== date) return []
  // One visibility boundary for screen, search, team/grand totals and print.
  // Stored worker, attendance, evidence and payment records are never changed.
  return (data.workers || []).filter(worker => !isSpecialStaffWorker(worker)).flatMap(worker => {
    const attendance=(data.attendance || []).find(a=>a.worker_id===worker.id && a.attendance_date===date)
    const payment=(data.payments || []).find(p=>p.worker_id===worker.id && p.work_date===date)
    const decision=attendance?.biometric_sync_metadata?.supervisor_morning_review?.choice
    const conflict=['A','M'].includes(decision) || (attendance?.manual_override && attendance.status==='absent')
    const evidence=(data.sunday_evidence || []).find(e=>e.worker_id===worker.id)
    const present=evidence?.eligible===true && !conflict
    const punchCount=Math.max(0,Number(evidence?.punch_count)||0)
    const confirmed=payment && payment.payment_status!=='cancelled'
    const outsideEvidence=attendance?.attendance_source==='outside_work' && attendance.status==='present' && Number(attendance.attendance_day_fraction)>0
    if (!punchCount && !(evidence?.manual && present) && !outsideEvidence) return []
    const terms=(worker.payroll_compensation_terms || []).filter(t=>t.payment_type===worker.payment_type)
    const term=terms.find(t=>t.effective_from<=date && (!t.effective_to || t.effective_to>=date))
      || terms.find(t=>t.effective_from<=today && (!t.effective_to || t.effective_to>=today))
    const daily=confirmed?Number(payment.daily_value):worker.payment_type==='monthly'
      ? Number(term?.monthly_salary)>0 ? monthlyDailyValue(term.monthly_salary,data.rules?.monthly_working_day_divisor) : null :term?.daily_rate??null
    const currency=confirmed?payment.currency_code:term?.currency_code
    const settings=evidence?.sunday_settings||{},specific=settings.pay_model==='sunday_specific'
    const fixedMonthly=specific&&worker.payment_type==='monthly'
    const multiplier=confirmed?Number(payment.multiplier):specific?(fixedMonthly?1:2):Number(settings.pay_multiplier??2)
    const fixed= settings.sunday_fixed_pay==null||settings.sunday_fixed_pay===''?null:Number(settings.sunday_fixed_pay)
    const amount=!present?0:confirmed?Number(payment.base_amount??payment.amount):fixedMonthly?fixed:daily==null?null:Math.round(Number(daily)*multiplier*100)/100
    const transportAmount=!present?0:confirmed?Number(payment.transport_amount||0):specific?Number(settings.sunday_transport||0):0
    const missingSundayPay=fixedMonthly&&!confirmed&&(fixed==null||!currency)
    const overtimeMultiplier=specific?Number(settings.overtime_multiplier??1):1
    const sundayTerm={...term,overtime_rate_per_hour:term?.overtime_rate_per_hour==null?null:Number(term.overtime_rate_per_hour)*overtimeMultiplier}
    // Reuse date-specific precedence/approval/ownership; never spread a weekly
    // override onto Sunday or create another payable decision while reporting.
    const overtime=applyManualWeeklyOvertime({worker,term:sundayTerm,currency,details:[{date,row:attendance}],finalAmount:0,overtimeAmount:0},null,
      data.outsideWorkMovements||[],data.biometricOvertimeReviews||[],data.extraDayReviews||[])
    const overtimeMinutes=overtime.eveningOvertimeMinutes
    const overtimeAmount=!overtimeMinutes?0:overtime.missingRateBlocker?null:overtime.overtimeAmount
    const sundaySource=(data.biometricOvertimeReviews||[]).find(s=>s.sunday_evidence&&String(s.worker.id)===String(worker.id))
    const overtimeReviewStatus=sundaySource?biometricReviewRows([sundaySource])[0]?.status:null
    const canonicalCandidate=biometricReviewRows(data.biometricOvertimeReviews||[]).find(s=>String(s.worker.id)===String(worker.id)&&s.attendance.attendance_date===date)
    const candidateMinutes=canonicalCandidate?.minutes??(!Array.isArray(data.biometricOvertimeReviews)&&present?weeklyPayrollOvertimeForDetail({date,worker,row:{check_out:evidence?.checkout}}).eveningOvertimeMinutes:0)
    const displayOvertimeMinutes=canonicalCandidate?.approved_evidence_valid&&canonicalCandidate.approved_evidence?.approved_first_punch
      ?canonicalCandidate.approvedMinutes:candidateMinutes||overtimeMinutes
    const netAmount=payment?.payment_status==='cancelled'?0:amount==null||overtimeAmount==null?null:Math.round((amount+transportAmount+overtimeAmount)*100)/100
    const foreign=isSpecialStaffWorker(worker)
    const explicitPay=settings.custom===true && (settings.sunday_fixed_pay!=null || Number(settings.sunday_transport)>0)
    const attendanceOnly=foreign&&!explicitPay&&!confirmed
    const result={worker,attendance,payment,present,evidence,punchCount,outsideEvidence,conflict,currency,daily,amount,transportAmount,missingSundayPay,fixedMonthly,netAmount,overtimeMinutes,overtimeAmount,candidateMinutes,displayOvertimeMinutes,overtimeReviewStatus,
      multiplier,canConfirm:present && !confirmed && daily!=null && Boolean(currency)}
    return [{...result,foreign,attendanceOnly,...(attendanceOnly?{amount:null,transportAmount:null,missingSundayPay:false,canConfirm:false,netAmount:overtimeMinutes>0?overtimeAmount:null}:{})}]

  })
}

export function sundayReportTotals(rows){
 const totals={workers:rows.length,present:0,onePunch:0,twoPunch:0,currencies:{},baseCurrencies:{},transportCurrencies:{},overtimeCurrencies:{},currencyCounts:{},incompleteWorkers:0,overtimeMinutes:0,overtimeMinutesByCurrency:{}}
 for(const row of rows){
  if(row.present)totals.present++
  if(row.punchCount===1)totals.onePunch++
  if(row.punchCount>=2)totals.twoPunch++
  if(row.attendanceOnly && !(row.overtimeMinutes>0))continue
  totals.overtimeMinutes+=row.overtimeMinutes||0
  const currency=row.currency||'UNCONFIGURED'
  totals.overtimeMinutesByCurrency[currency]=(totals.overtimeMinutesByCurrency[currency]||0)+(Number(row.overtimeMinutes)||0)
  totals.currencyCounts[currency]=(totals.currencyCounts[currency]||0)+1
  const known=value=>value!=null&&Number.isFinite(Number(value))?Number(value):0
  const base=known(row.amount),transport=known(row.transportAmount),overtime=known(row.overtimeAmount)
  if(!row.attendanceOnly && (row.amount==null||row.overtimeAmount===null||currency==='UNCONFIGURED'))totals.incompleteWorkers++
  // Missing configuration must not erase other workers' known payable amounts.
  // This is a report subtotal, never a replacement worker payroll calculation.
  const net=row.netAmount==null?base+transport+overtime:known(row.netAmount)
  for(const [key,value] of [['baseCurrencies',base],['transportCurrencies',transport],['overtimeCurrencies',overtime],['currencies',net]]){
   totals[key][currency]=(Math.round((totals[key][currency]||0)*100)+Math.round(value*100))/100
  }
 }
 return totals
}
export function sundayTotalCurrencies(totals){
 const currencies=Object.keys(totals.currencyCounts||totals.currencies)
 const payable=currencies.filter(currency=>['baseCurrencies','transportCurrencies','overtimeCurrencies','currencies'].some(key=>Number(totals[key]?.[currency])!==0&&Number.isFinite(Number(totals[key]?.[currency]))))
 // Never concatenate currencies or convert them. Real multi-currency pay gets
 // separate aligned rows; foreign zero-only placeholders add no payroll value.
 return payable.length?payable:currencies.sort((a,b)=>(totals.currencyCounts?.[b]||0)-(totals.currencyCounts?.[a]||0)).slice(0,1)
}
export function sundayTeamGroups(rows){
 const groups=new Map()
 for(const row of rows){const id=row.worker.team_id||'unassigned';if(!groups.has(id))groups.set(id,{id,name:row.worker.team_name||'',rows:[]});groups.get(id).rows.push(row)}
 return [...groups.values()].map(group=>({...group,totals:sundayReportTotals(group.rows)})).sort((a,b)=>a.name.localeCompare(b.name))
}

// Sunday belongs to the following six-day payroll. The ledger reservation is
// checked again atomically by the database when a Draft is saved.
export function applyWeeklySundayPay(line, data, monday) {
  const run=(data.runs || []).find(r=>r.payment_type==='weekly' && r.weekly_period_start===monday && r.status==='draft')
  const byId=new Map()
  for(const payment of data.sundayPayments || []) {
    if(payment.worker_id!==line.worker.id || payment.work_date!==sundayBefore(monday)
      || payment.payment_status!=='unpaid' || payment.payroll_eligible===false || payment.currency_code!==line.currency
      || (payment.settled_payroll_run_id && payment.settled_payroll_run_id!==run?.id)) continue
    byId.set(payment.id,{id:payment.id,worker_id:payment.worker_id,work_date:payment.work_date,amount:Number(payment.amount),currency_code:payment.currency_code})
  }
  const sundayPayments=[...byId.values()].sort((a,b)=>a.id.localeCompare(b.id))
  const sundayCarryAmount=Math.round(sundayPayments.reduce((sum,p)=>sum+p.amount,0)*100)/100
  return {...line,sundayPayments,sundayCarryAmount,
    bonusAmount:Number(line.bonusAmount || 0)-Number(line.sundayCarryAmount || 0)+sundayCarryAmount,
    finalAmount:Math.round((line.finalAmount-Number(line.sundayCarryAmount || 0)+sundayCarryAmount)*100)/100}
}
