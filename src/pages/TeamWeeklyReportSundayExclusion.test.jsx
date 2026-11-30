import WeeklyPayrollTeamSummary from '../components/Payroll/WeeklyPayrollTeamSummary.jsx'
// @vitest-environment jsdom
import React from 'react'
import { afterEach, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, waitFor } from '@testing-library/react'
import TeamWeeklyReport from './TeamWeeklyReport.jsx'
import { LanguageProvider } from '../i18n/LanguageContext.jsx'
import { teamWeeklyReport } from '../utils/teamWeeklyReport.js'
const mocks=vi.hoisted(()=>({load:vi.fn()}))
vi.mock('../api/payrollOperationsApi',()=>({getPayrollOperationsDataRequest:mocks.load}))
globalThis.React=React
afterEach(()=>{cleanup();vi.restoreAllMocks();localStorage.clear();window.history.replaceState({},'','/')})
const week='2026-11-23'
function fixture() {
 const examples=[
  {team:'Cleaner',base:655500,ot:0,double:0,transport:0,sunday:146000},
  {team:'Livraison',base:1080500,ot:33110,double:0,transport:10000,sunday:133000},
  {team:'Peinture fixture',base:1000,ot:100,double:500,transport:50,sunday:200},
  // Remaining aggregate components reconcile the supplied grand-total example.
  {team:'Other teams fixture',base:3992000,ot:196140.01,double:1486500,transport:56616.67,sunday:999},
 ]
 return {workers:[],attendance:[],rules:{},holidays:[],runs:[{id:'paid',status:'paid',payment_type:'weekly',weekly_period_start:week,weekly_period_end:'2026-11-28'}],
 payrollLines:examples.map((e,i)=>({id:String(i),worker_id:String(i),worker_name_snapshot:e.team,payroll_run_id:'paid',payment_type_snapshot:'weekly',currency_code_snapshot:'CDF',
  present_days:1,half_days:0,absent_days:0,overtime_hours:e.ot>0?.5:0,overtime_amount:e.ot,transport_amount:e.transport,
  final_amount:e.base+e.ot+e.double+e.transport+e.sunday,compensation_snapshot:{overtime_rate_per_hour:e.ot*2},
  calculation_snapshot:{evening_overtime_minutes:e.ot>0?30:0,extra_day_amount:e.double,extra_days:e.double>0?1:0,sunday_carry_amount:e.sunday},
  attendance_summary_snapshot:{manual_overtime_source_version:1,payable_overtime_source_version:2,weekly_payout_source_version:3,
   worker_identity_snapshot:{team_id:String(i),team_name:e.team},days:[]}}))}
}
it('excludes Sunday from Cleaner, Livraison, every other team and the supplied grand total without changing snapshots',()=>{
 const data=fixture(),before=JSON.stringify(data),report=teamWeeklyReport(data,week)
 expect(report.groups.find(g=>g.name==='Cleaner').totals.currencies.CDF.finalAmount).toBe(655500)
 expect(report.groups.find(g=>g.name==='Livraison').totals.currencies.CDF.finalAmount).toBe(1123610)
 expect(report.groups.find(g=>g.name==='Peinture fixture').totals.currencies.CDF.finalAmount).toBe(1650)
 const total=report.totals.currencies.CDF
 expect(total).toMatchObject({basePay:5729000,overtimeAmount:229350.01,extraDayAmount:1487000,transportAmount:66666.67,finalAmount:7512016.68})
 expect(total.finalAmount).toBe(Math.round((total.basePay+total.overtimeAmount+total.extraDayAmount+total.transportAmount)*100)/100)
 expect(JSON.stringify(data)).toBe(before)
})
it('excludes frozen monthly Sunday carry while retaining zero monthly weekly base',()=>{
 const data=fixture();data.payrollLines=[{...data.payrollLines[0],payment_type_snapshot:'monthly',final_amount:300,
  overtime_hours:.5,overtime_amount:40,transport_amount:10,compensation_snapshot:{overtime_rate_per_hour:80},
  calculation_snapshot:{evening_overtime_minutes:30,extra_day_amount:50,extra_days:1,sunday_carry_amount:200}}]
 expect(teamWeeklyReport(data,week).lines[0]).toMatchObject({basePay:0,overtimeAmount:40,transportAmount:10,extraDayAmount:50,finalAmount:100})
})
it('screen and print-all/summary use the same Sunday-free net without adding a Sunday column',async()=>{
 localStorage.setItem('workers_app_language','en');window.history.replaceState({},'', '/?date='+week)
 mocks.load.mockResolvedValue(fixture())
 const popup={document:{write:vi.fn(),close:vi.fn(),fonts:{ready:Promise.resolve()}},focus:vi.fn(),print:vi.fn()}
 vi.spyOn(window,'open').mockReturnValue(popup)
 const {container}=render(<LanguageProvider><TeamWeeklyReport /></LanguageProvider>)
 await waitFor(()=>expect(container.querySelector('.team-report-summary tbody tr')).toBeTruthy())
 const summary=container.querySelector('.team-report-summary')
 const cleaner=[...summary.querySelectorAll('tbody tr')].find(row=>row.textContent.includes('Cleaner'))
 expect(cleaner.lastElementChild.textContent).toContain('655,500.00')
 expect(summary.querySelector('tfoot tr').lastElementChild.textContent).toContain('7,512,016.68')
 expect([...summary.querySelectorAll('thead th')].some(th=>/Sunday/i.test(th.textContent))).toBe(false)
 for (const button of container.querySelectorAll('.team-report-controls button')) {
  fireEvent.click(button)
  const html=popup.document.write.mock.calls.at(-1)[0]
  expect(html).toContain('7,512,016.68');expect(html).not.toContain('801,500.00');expect(html).not.toContain('1,256,610.00')
 }
})

it('main payroll summary displays Sunday-free team totals and a Double OT money column',()=>{
 localStorage.setItem('workers_app_language','en')
 const groups=[{id:'cleaner',name:'Cleaner',lines:[{currency:'CDF',attendanceWage:655500,transportAmount:0,overtimeAmount:0,extraDayAmount:0,sundayCarryAmount:146000,finalAmount:801500}]}]
 const {container}=render(<LanguageProvider><WeeklyPayrollTeamSummary groups={groups} /></LanguageProvider>)
 const summary=container.querySelector('.weekly-team-summary')
 expect(summary.tBodies[0].rows[0].lastElementChild.textContent).toContain('655,500.00')
 expect([...summary.tHead.querySelectorAll('th')].some(th=>/Double/i.test(th.textContent))).toBe(true)
 expect(container.textContent).not.toContain('801,500.00')
 expect(groups[0].lines[0].finalAmount).toBe(801500)
})
