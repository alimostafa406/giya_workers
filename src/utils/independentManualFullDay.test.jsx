// @vitest-environment jsdom
import {it,expect} from 'vitest'
import {calculateWeeklyPayoutLine} from './weeklyPayoutLines'
import {biometricReviewRows,biometricOvertimeMinutes} from './biometricOvertimeReview'
import {fullExtraDayLabel} from './teamWeeklyReportDayOvertime'
const date='2026-12-02',week='2026-11-30'
const worker={id:'w',full_name:'Worker',is_active:true,payment_type:'weekly',team_id:'t',team_name:'Team',payroll_compensation:{daily_rate:20000,currency_code:'CDF',daily_transport_allowance:0,overtime_rate_per_hour:2500}}
it.each(['18:00:00','20:00:00','22:00:00'])('manual transfer at %s is Pending without automatic eligibility, pays once only after approval, and rejection releases hourly review',checkout=>{
 const attendance={id:'a',worker_id:'w',attendance_date:date,status:'present',attendance_source:'biometric',check_in:'08:00:00',check_out:checkout,canonical_final_checkout_at:date+'T'+checkout+'+01:00'}
 const minutes=biometricOvertimeMinutes(worker,attendance,date)
 for(const status of ['pending','approved','rejected']){
  const entry={worker_id:'w',work_date:date,status,source_type:'manual_transfer_from_biometric_ot',source:{qualified:true,manual_transfer:true,fingerprint:'f'},review:{source_fingerprint:'f'},payroll_source:status==='approved'?{date,amount:20000,currency:'CDF',extra_days:1}:null}
  const bio={worker,attendance,review:null,source_fingerprint:'bio',midnight_double_ot:false,extra_day_review_blocked:status!=='rejected',extra_day_payable:status==='approved',full_extra_day_source_type:'manual_transfer_from_biometric_ot',full_extra_day_review_status:status}
  const data={workers:[worker],attendance:[attendance],rules:{},extraDayReviews:[entry],biometricOvertimeReviews:[bio]}
  const line=calculateWeeklyPayoutLine(data,week,worker)
  expect(line.extraDays).toBe(status==='approved'?1:0)
  expect(line.extraDayAmount).toBe(status==='approved'?20000:0)
  expect(line.overtimeAmount).toBe(0)
  expect(line.finalAmount).toBe(status==='approved'?40000:20000)
  expect(biometricReviewRows([bio])).toHaveLength(status==='rejected'?1:0)
  expect(fullExtraDayLabel(line,date,'en')).toBe(status==='pending'?'manually transferred extra day — pending approval':status==='approved'?'extra day':'')
  if(status==='rejected'){
   bio.review={decision:'approved',minutes,source_fingerprint:'bio',version:1}
   const restored=calculateWeeklyPayoutLine(data,week,worker)
   expect(restored.extraDayAmount).toBe(0);expect(restored.overtimeAmount).toBe(minutes/60*2500)
  }
 }
})
