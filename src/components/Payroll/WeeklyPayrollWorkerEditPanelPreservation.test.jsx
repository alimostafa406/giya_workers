// @vitest-environment jsdom
import React from 'react'
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import Panel from './WeeklyPayrollWorkerEditPanel'
vi.stubGlobal('React',React)
vi.mock('../../i18n/LanguageContext',()=>({useTranslation:()=>({t:k=>k,language:'en'})}))
vi.mock('../../api/payrollSettingsApi',()=>({localIsoDate:()=> '2026-12-05'}))
afterEach(cleanup)
it.each(['payroll.monthlyTransport','payroll.overtimeRate'])('edit form uses real salary/cycle when changing %s',label=>{
 const term={payment_type:'monthly',effective_from:'2026-09-11',monthly_salary:750000,monthly_payroll_cycle_start_date:'2026-09-01',currency_code:'CDF',daily_transport_allowance:30000,overtime_rate_per_hour:3500}
 const line={worker:{id:'ilunga-reference',full_name:'ILUNGA',employee_code:'141',payment_type:'monthly',monthly_salary:750000,payroll_compensation:term,payroll_compensation_terms:[term]},term:{...term,monthly_salary:0,monthly_payroll_cycle_start_date:null},details:[],rules:{monthly_working_day_divisor:26}}
 const save=vi.fn();render(<Panel line={line} dates={[]} onSave={save} onClose={()=>{}} />)
 expect(screen.getByLabelText('payroll.monthlySalary').value).toBe('750000')
 expect(screen.getByLabelText('payroll.cycleStart').value).toBe('2026-09-01')
 fireEvent.change(screen.getByLabelText(label),{target:{value:'40000'}})
 fireEvent.click(screen.getByRole('button',{name:'common.save'}))
 expect(save.mock.calls[0][1].compensation).toMatchObject({monthlySalary:750000,monthlyCycleStart:'2026-09-01',monthlySalaryEdited:false,monthlyCycleEdited:false})
})
