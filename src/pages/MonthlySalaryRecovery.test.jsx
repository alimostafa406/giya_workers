// @vitest-environment jsdom
import React from 'react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen,waitFor,within} from '@testing-library/react'
import {readFileSync} from 'node:fs'
import Page from './MonthlySalaryRecovery'
vi.stubGlobal('React',React)
const m=vi.hoisted(()=>({load:vi.fn(),decide:vi.fn()}))
vi.mock('../api/monthlySalaryRecoveryApi',()=>({getMonthlySalaryRecovery:m.load,decideMonthlySalaryRecovery:m.decide}))
vi.mock('../i18n/LanguageContext',()=>({useTranslation:()=>({t:k=>k})}))
const row={worker_id:'ilunga',worker:{full_name:'ILUNGA',employee_code:'141',team_id:'paint',team_name:'Peinture Raghibe'},classification:'likely',first_zero_date:'2026-10-31',zero_terms:2,current_term:{monthly_salary:0,currency_code:'CDF',daily_transport_allowance:30000,overtime_rate_per_hour:3500},prior_term:{monthly_salary:750000,currency_code:'CDF',effective_from:'2026-09-11',monthly_payroll_cycle_start_date:'2026-09-01'},suggested_salary:750000,effective_date:'2026-12-05',can_restore:true,fingerprint:'fp'}
beforeEach(()=>{m.load.mockResolvedValue([row,{...row,worker_id:'unknown',worker:{full_name:'Unknown',employee_code:'2',team_id:'other',team_name:'Other'},classification:'undetermined',can_restore:false,prior_term:null,suggested_salary:null}]);m.decide.mockResolvedValue({})})
afterEach(()=>{cleanup();vi.clearAllMocks()})
it('shows ILUNGA candidate without auto-saving; requires modal confirmation and explicit cycle selection',async()=>{
 render(<Page/>);await screen.findByText('ILUNGA')
 expect(screen.getByText(/750,000/)).toBeTruthy();expect(m.decide).not.toHaveBeenCalled()
 fireEvent.click(screen.getAllByRole('button',{name:'استعادة الراتب السابق'})[0])
 const modal=screen.getByRole('dialog');expect(within(modal).getByText('2026-12-05')).toBeTruthy()
 expect(m.decide).not.toHaveBeenCalled();fireEvent.click(within(modal).getByRole('checkbox'))
 fireEvent.click(within(modal).getByRole('button',{name:'تأكيد الاستعادة'}))
 await waitFor(()=>expect(m.decide).toHaveBeenCalledWith(row,'restored',true,true))
})
it('filters team/classification and blocks unknown candidate restore',async()=>{
 render(<Page/>);await screen.findByText('Unknown')
 fireEvent.change(screen.getByLabelText('الحالة'),{target:{value:'undetermined'}})
 expect(screen.queryByText('ILUNGA')).toBeNull()
 expect(screen.getByRole('button',{name:'استعادة الراتب السابق'}).disabled).toBe(true)
 fireEvent.click(screen.getByRole('button',{name:'رفض الاستعادة'}));await waitFor(()=>expect(m.decide).toHaveBeenCalledWith(expect.objectContaining({worker_id:'unknown'}),'rejected',false,false))
})
it('is exposed through existing admin-protected route and sidebar',()=>{
 const router=readFileSync('src/routes/AppRouter.jsx','utf8')
 expect(router).toContain('path="/payroll/monthly-salary-recovery" element={<MonthlySalaryRecovery')
 expect(readFileSync('src/components/Sidebar/Sidebar.jsx','utf8')).toContain("to: '/payroll/monthly-salary-recovery'")
})
