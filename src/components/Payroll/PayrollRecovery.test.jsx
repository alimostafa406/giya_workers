// @vitest-environment jsdom
import React from 'react'
import {cleanup,render} from '@testing-library/react'
import {afterEach,expect,it,vi} from 'vitest'
import WeeklyPayrollSheet from './WeeklyPayrollSheet'
import PayrollRecoveryLedger from './PayrollRecoveryLedger'
vi.mock('../../i18n/LanguageContext',()=>({useTranslation:()=>({language:'ar',t:k=>k})}))
vi.stubGlobal('React',React)
afterEach(cleanup)
it('shows the separate deduction and matching footer in screen/print table without hiding net',()=>{
 const line={worker:{id:'w',full_name:'PAUL',employee_code:'14'},currency:'CDF',term:{daily_rate:20000,daily_transport_allowance:0,overtime_rate_per_hour:0},details:[],attendanceWage:20000,transportAmount:0,overtimeAmount:0,eveningOvertimeMinutes:0,presentDays:1,halfDays:0,absentDays:0,recoveryAmount:20000,finalAmount:0}
 const {container}=render(<WeeklyPayrollSheet lines={[line]} dates={['2026-11-30']} onEdit={()=>{}}/>)
 expect(container.textContent).toContain('تصحيح قبض سابق')
 expect(container.querySelector('tbody tr').children).toHaveLength(container.querySelector('thead tr').children.length)
 expect(container.querySelector('[data-total="recovery"]').textContent).toContain('20,000')
 expect(container.querySelector('[data-total="payable"]').textContent).toContain('0.00')
})
it('exposes worker-linked pending balance and source/target weeks',()=>{
 const {container}=render(<PayrollRecoveryLedger entries={[{id:'r',worker_name:'PAUL',employee_code:'14',team_name:'Cleaner',original_amount:29000,remaining_amount:9000,status:'partial',source_week_start:'2026-11-23',source_week_end:'2026-11-28',eligible_from:'2026-11-30',deductions:[{week_start:'2026-11-30',week_end:'2026-12-05',amount:20000,consumed_at:'2026-12-05'}]}]}/>)
 expect(container.textContent).toContain('تصحيح قبض الأحد السابق');expect(container.textContent).toContain('9,000');expect(container.textContent).toContain('2026-12-05')
})
