// @vitest-environment jsdom
import React from 'react'
import {afterEach,expect,it,vi} from 'vitest'
import {cleanup,fireEvent,render,screen} from '@testing-library/react'
import {MemoryRouter} from 'react-router-dom'
import Sidebar from '../Sidebar/Sidebar'
import Panel from './WeeklyPayrollWorkerEditPanel'
vi.stubGlobal('React',React)
vi.mock('../../i18n/LanguageContext',()=>({useTranslation:()=>({t:k=>k,language:'ar'})}))
vi.mock('../../api/payrollSettingsApi',()=>({localIsoDate:()=> '2026-12-08'}))
afterEach(cleanup)
it('Sunday payroll is reachable from its dedicated sidebar entry',()=>{
 render(<MemoryRouter><Sidebar isOpen onClose={()=>{}}/></MemoryRouter>)
 const link=screen.getByRole('link',{name:'\u0642\u0628\u0636 \u0627\u0644\u0623\u062d\u062f'})
 expect(link.getAttribute('href')).toBe('/payroll/sunday')
})
it('weekly worker editing neither exposes nor submits Sunday payment controls',()=>{
 const term={payment_type:'weekly',effective_from:'2026-01-01',daily_rate:20000,currency_code:'CDF',daily_transport_allowance:0,overtime_rate_per_hour:3500}
 const line={worker:{id:'w',full_name:'Worker',payment_type:'weekly',payroll_compensation:term,payroll_compensation_terms:[term]},term,details:[],rules:{},sundayDate:'2026-12-06',sundayPayment:{id:'s',payment_status:'unpaid',amount:40000}}
 const save=vi.fn(),{container}=render(<Panel line={line} dates={[]} onSave={save} onClose={()=>{}}/>)
 expect(container.querySelector('a[href*="sunday"]')).toBeNull()
 expect(container.textContent).not.toMatch(/\u0627\u0644\u0623\u062d\u062f|Sunday/)
 fireEvent.click(screen.getByRole('button',{name:'common.save'}))
 expect(save.mock.calls[0][1]).not.toHaveProperty('sundayWorked')
 expect(line.sundayPayment).toEqual({id:'s',payment_status:'unpaid',amount:40000})
})
