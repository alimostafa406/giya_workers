// @vitest-environment jsdom
import React from 'react'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import MonthlySalary from './MonthlySalary'
vi.stubGlobal('React',React)
const api=vi.hoisted(()=>({setup:vi.fn(),period:vi.fn(),save:vi.fn(),status:vi.fn()}))
vi.mock('../api/monthlySalaryApi',()=>({getMonthlySalarySetup:api.setup,getMonthlySalaryPeriod:api.period}))
vi.mock('../api/payrollOperationsApi',()=>({persistPayrollDraftRequest:api.save,setWeeklyPayrollRunStatusRequest:api.status}))
vi.mock('../utils/attendanceOperationalGate',()=>({kinshasaClock:()=>({date:'2026-12-03'})}))
vi.mock('../i18n/LanguageContext',()=>({useTranslation:()=>({direction:'rtl',t:k=>k})}))
afterEach(cleanup)
beforeEach(()=>{
 vi.clearAllMocks()
 const worker={id:'m',full_name:'Monthly Worker',employee_code:'1',team_name:'Team',payment_type:'monthly',payroll_compensation:{id:'t',currency_code:'CDF',monthly_salary:650000,monthly_payroll_cycle_start_date:'2026-09-01',daily_transport_allowance:20000,overtime_rate_per_hour:3500}}
 const setup={workers:[worker,{...worker,id:'puati',full_name:'PUATI',employee_code:'143',payroll_compensation:{...worker.payroll_compensation,monthly_payroll_cycle_start_date:null}},{...worker,id:'weekly',full_name:'Weekly Worker',payment_type:'weekly'}],rules:{id:'r',monthly_working_day_divisor:26,half_day_multiplier:.5}}
 api.setup.mockResolvedValue(setup)
 api.period.mockImplementation(async(s,g)=>({...s,runs:[],payrollLines:[],salarySources:{m:'source'},attendance:[{id:'a',worker_id:'m',attendance_date:g.start,status:'present',attendance_source:'outside_work',manual_override:false}],outsideWorkMovements:[]}))
})
it('shows salary-only money, missing PUATI anchor, and read-only daily attendance; saves monthly not weekly',async()=>{
 const {container}=render(<MonthlySalary/>)
 await screen.findByRole('button',{name:'Monthly Worker'})
 expect(screen.getByRole('heading',{name:'المعاش الشهري'})).toBeTruthy()
 expect(container.textContent).toContain('PUATI')
 expect(container.textContent).not.toContain('Weekly Worker')
 expect(container.textContent).toContain('غير محددة')
 expect(container.querySelector('table').textContent).not.toContain('بدل النقل')
 fireEvent.click(screen.getByRole('button',{name:'Monthly Worker'}))
 expect(screen.getByText('المصدر')).toBeTruthy()
 expect(container.textContent).toContain('outside_work')
 expect(container.querySelector('[role="dialog"] input,[role="dialog"] select')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'common.cancel'}))
 fireEvent.click(screen.getByRole('button',{name:'payroll.saveDraft'}))
 await waitFor(()=>expect(api.save).toHaveBeenCalledOnce())
 const payload=api.save.mock.calls[0][0]
 expect(payload.paymentType).toBe('monthly');expect(payload.lines[0]).toMatchObject({monthlySalaryOnly:true,overtimeAmount:0,transportAmount:0,bonusAmount:0})
 expect(api.status).not.toHaveBeenCalled()
})
it('is linked from the protected router, sidebar and existing payroll page',()=>{
 expect(readFileSync('src/routes/AppRouter.jsx','utf8')).toContain('path="/payroll/monthly-salary" element={<MonthlySalary')
 expect(readFileSync('src/components/Sidebar/Sidebar.jsx','utf8')).toContain("to: '/payroll/monthly-salary'")
 expect(readFileSync('src/pages/Payroll.jsx','utf8')).toContain('to="/payroll/monthly-salary"')
})

it('isolates monthly presentation from the weekly payroll route',()=>{
 const weekly=readFileSync('src/pages/Payroll.jsx','utf8')
 expect(weekly).not.toContain("import MonthlySalary")
 expect(weekly).not.toContain('<MonthlySalary')
 expect(weekly).toContain('<PayrollOperations />')
 const css=readFileSync('src/pages/MonthlySalary.css','utf8')
 expect(css.split('\n').filter(line=>line.includes('{')).every(line=>line.startsWith('.monthly-salary-page'))).toBe(true)
 expect(readFileSync('src/pages/MonthlySalary.jsx','utf8')).toContain('monthly-salary-page space-y-3')
})
