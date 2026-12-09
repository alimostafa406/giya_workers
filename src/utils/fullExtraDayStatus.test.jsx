// @vitest-environment jsdom
import React from 'react'
import {it,expect,vi} from 'vitest'
import {render,cleanup} from '@testing-library/react'
import {afterEach} from 'vitest'
import {fullExtraDayLabel} from './teamWeeklyReportDayOvertime'
import {calculateWeeklyPayoutLine} from './weeklyPayoutLines'
import PayableAttendanceDay from '../components/Payroll/PayableAttendanceDay'
vi.mock('../i18n/LanguageContext',()=>({useTranslation:()=>({language:'ar'})}))
globalThis.React=React
afterEach(cleanup)
const date='2026-12-01',week='2026-11-30'
const worker={id:'w',full_name:'Worker',is_active:true,payment_type:'weekly',team_id:'t',team_name:'Team',payroll_compensation:{daily_rate:20000,currency_code:'CDF',overtime_rate_per_hour:2500,daily_transport_allowance:0}}
const attendance={id:'a',worker_id:'w',attendance_date:date,status:'present',attendance_source:'biometric',check_in:'08:00',check_out:'00:33:56',canonical_final_checkout_at:'2026-12-02T00:33:56+01:00'}
it.each(['pending','approved','rejected','stale'])('uses canonical %s status without adding hourly/full-day pay twice',status=>{
 const review={worker_id:'w',work_date:date,status,source:{qualified:true,fingerprint:'fp'},review:{source_fingerprint:'fp'},payroll_source:status==='approved'?{date,amount:20000,currency:'CDF',extra_days:1}:null}
 const bio={worker,attendance,midnight_double_ot:status!=='rejected',extra_day_payable:status==='approved',full_extra_day_review_status:status,extra_day_review_blocked:status!=='rejected'}
 const line=calculateWeeklyPayoutLine({workers:[worker],attendance:[attendance],rules:{},extraDayReviews:[review],biometricOvertimeReviews:[bio]},week,worker)
 expect(line.extraDays).toBe(status==='approved'?1:0)
 expect(line.extraDayAmount).toBe(status==='approved'?20000:0)
 expect(line.overtimeAmount).toBe(0)
 const expected=status==='approved'?'\u064a\u0648\u0645 \u0625\u0636\u0627\u0641\u064a':status==='pending'?'\u064a\u0648\u0645 \u0625\u0636\u0627\u0641\u064a \u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629':''
 expect(fullExtraDayLabel(line,date,'ar')).toBe(expected)
 const view=render(<PayableAttendanceDay line={line} date={date} statusText={'\u062d\u0627\u0636\u0631'}/>);
 expect(view.container.querySelector('[data-payroll-day-status]').textContent).toBe('\u062d\u0627\u0636\u0631')
 expect(view.container.querySelector('[data-payroll-day-review]')?.textContent||'').toBe(expected)
 expect(view.container.textContent).not.toContain('\u062f\u0648\u0628\u0644')
})
it('never infers approval from an old suppression-only snapshot',()=>{
 expect(fullExtraDayLabel({payableOvertimeDays:[{date,source:'extra_day_supersedes_hourly'}]},date)).toBe('')
 expect(fullExtraDayLabel({extraDayPremiums:[{date,extra_days:1}],payableOvertimeDays:[]},date,'en')).toBe('extra day')
})
it('does not mark an ineligible candidate',()=>expect(fullExtraDayLabel({payableOvertimeDays:[{date,full_extra_day_status:'ineligible'}]},date)).toBe(''))


it('does not label an hours-only manual exception as a full extra day',()=>{
 const exception={id:'e',version:1,date,extra_days:0,minutes:120,daily_wage:20000,hourly_rate:2500,full_day_amount:0,hourly_amount:5000,currency:'CDF'}
 const entry={worker_id:'w',work_date:date,status:'approved',manual_exception:exception,source:{qualified:true,fingerprint:'f'},review:{source_fingerprint:'f'},payroll_source:null}
 const line=calculateWeeklyPayoutLine({workers:[worker],attendance:[attendance],rules:{},extraDayReviews:[entry]},week,worker)
 expect(line.extraDays).toBe(0);expect(line.overtimeAmount).toBe(5000)
 expect(fullExtraDayLabel(line,date)).toBe('')
})

it.each(['automatic_after_2330','manual_transfer_from_biometric_ot'])('renders %s Pending review below attendance without mutating the ledger',source=>{
 const line={payableOvertimeDays:[{date,full_extra_day_status:'pending',full_extra_day_source_type:source}],extraDayPremiums:[]}
 const before=JSON.stringify(line),view=render(<PayableAttendanceDay line={line} date={date} statusText={'\u062d\u0627\u0636\u0631'}/>);
 const cell=view.container.querySelector('[data-payroll-day]')
 expect(cell.children).toHaveLength(2)
 expect(cell.children[0].hasAttribute('data-payroll-day-status')).toBe(true)
 expect(cell.children[1].tagName).toBe('SMALL')
 expect(cell.children[1].hasAttribute('data-payroll-day-review')).toBe(true)
 expect(cell.textContent).not.toContain(' + ')
 expect(cell.children[1].textContent).toBe(source==='manual_transfer_from_biometric_ot'?'\u0645\u062d\u0648\u0644 \u064a\u062f\u0648\u064a\u064b\u0627 \u2014 \u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629':'\u064a\u0648\u0645 \u0625\u0636\u0627\u0641\u064a \u0628\u0627\u0646\u062a\u0638\u0627\u0631 \u0627\u0644\u0645\u0648\u0627\u0641\u0642\u0629')
 expect(JSON.stringify(line)).toBe(before)
})
