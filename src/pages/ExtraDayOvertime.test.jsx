// @vitest-environment jsdom
import React from 'react'
import {afterEach,beforeEach,expect,it,vi} from 'vitest'
import {readFileSync} from 'node:fs'
import {cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react'
import ExtraDayOvertime from './ExtraDayOvertime'
globalThis.React=React
const m=vi.hoisted(()=>({reviews:vi.fn(),decide:vi.fn()}))
vi.mock('../api/extraDayOvertimeApi',()=>({getExtraDayEndReviews:m.reviews,getExtraDayTeams:async()=>[{id:'painting',name:'Peinture Raghibe'},{id:'other',name:'Any Other Team'}],decideExtraDays:m.decide}))
vi.mock('../utils/attendanceOperationalGate',()=>({kinshasaClock:()=>({date:'2026-11-14'})}))
const row=name=>({rule_id:'internal',worker_id:name,work_date:'2026-11-13',status:'pending',locked:false,review:{version:0},source:{fingerprint:'real',worker:{full_name:name,employee_code:name,team_name:'Peinture Raghibe'},attendance:{status:'present'},events:[{id:'event',employee_no:'025',device:'office-main',timestamp:'2026-11-13T22:48:00Z'}],start:'2026-11-13T06:50:00Z',end:'2026-11-13T22:48:00Z',special_start:'2026-11-13T16:00:00Z',qualifying_threshold:'2026-11-13T23:00:00Z',qualified:true,daily_wage:20000,currency:'CDF',duration_minutes:408}})
beforeEach(()=>{m.reviews.mockResolvedValue([row('A'),row('B')]);m.decide.mockResolvedValue([])})
afterEach(()=>{cleanup();vi.clearAllMocks()})
async function chooseTeam(team='painting'){
 await screen.findByRole('option',{name:'Peinture Raghibe'})
 fireEvent.change(screen.getByLabelText('التاريخ'),{target:{value:'2026-11-13'}})
 fireEvent.change(screen.getByLabelText('الفريق'),{target:{value:team}})
 expect(m.reviews).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:'عرض العمال المستحقين'}))
 await screen.findByLabelText('اختيار A')
}
it('date/team loads evidence without rule creation, also supports arbitrary teams',async()=>{
 render(<ExtraDayOvertime />)
 expect(m.reviews).not.toHaveBeenCalled()
 expect(screen.queryByLabelText('بداية العمل الخاص')).toBeNull()
 expect(screen.getByLabelText('نهاية العمل الخاص').value).toBe('00:00:00')
 expect(screen.getByLabelText('سماح النهاية بالدقائق').value).toBe('0')
 expect(screen.getByLabelText('نهاية العمل الخاص').readOnly).toBe(true)
 expect(screen.getByLabelText('سماح النهاية بالدقائق').readOnly).toBe(true)
 expect(screen.queryByText('اسم القاعدة')).toBeNull();expect(screen.queryByText('حفظ القاعدة')).toBeNull()
 await chooseTeam()
 expect(m.reviews).toHaveBeenLastCalledWith('2026-11-13','painting','00:00:00','0')
 expect(screen.getAllByText('00:00:00')).toHaveLength(2)
 fireEvent.change(screen.getByLabelText('الفريق'),{target:{value:'other'}})
 expect(screen.queryByLabelText('اختيار A')).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'عرض العمال المستحقين'}))
 await waitFor(()=>expect(m.reviews).toHaveBeenLastCalledWith('2026-11-13','other','00:00:00','0'))
})
it.each(['approved','rejected'])('bulk %s sends selected workers only, selection itself never pays',async decision=>{
 m.reviews.mockResolvedValueOnce([row('A'),row('B')]).mockResolvedValue([{...row('A'),status:decision},row('B')])
 render(<ExtraDayOvertime />);await chooseTeam()
 fireEvent.click(screen.getByLabelText('اختيار A'))
 expect(m.decide).not.toHaveBeenCalled()
 fireEvent.click(screen.getByRole('button',{name:decision==='approved'?'موافقة على المختارين':'رفض المختارين'}))
 await waitFor(()=>expect(m.decide).toHaveBeenCalledWith([row('A')],decision))
 await screen.findByText('تم حفظ القرارات بنجاح')
 await waitFor(()=>expect(screen.queryByLabelText('اختيار A')).toBeNull())
 expect(screen.getAllByText(/20,000/)).toHaveLength(2)
})
it('select all visible excludes locked workers and reload displays persisted decision',async()=>{
 m.reviews.mockResolvedValueOnce([row('A'),{...row('B'),locked:true}]).mockResolvedValue([{...row('A'),status:'approved'},{...row('B'),locked:true}])
 render(<ExtraDayOvertime />);await chooseTeam()
 fireEvent.click(screen.getByRole('button',{name:'اختيار الكل الظاهر'}))
 expect(screen.getByLabelText('اختيار A').checked).toBe(true)
 expect(screen.getByLabelText('اختيار B').checked).toBe(false)
 fireEvent.click(screen.getByRole('button',{name:'موافقة على المختارين'}))
 await screen.findByText('تم حفظ القرارات بنجاح')
 await waitFor(()=>expect(screen.queryByLabelText('اختيار A')).toBeNull())
 fireEvent.change(screen.getByLabelText('الحالة'),{target:{value:'approved'}})
 expect(screen.getByLabelText('اختيار A').disabled).toBe(true)
 expect(screen.getByRole('button',{name:'موافقة',exact:true}).disabled).toBe(true)
 expect(m.decide).toHaveBeenCalledWith([row('A')],'approved')
})
it('ignores stale asynchronous responses when date/team changes',async()=>{
 let resolveOld
 m.reviews.mockImplementationOnce(()=>new Promise(resolve=>{resolveOld=resolve})).mockResolvedValue([row('New')])
 render(<ExtraDayOvertime />)
 await screen.findByRole('option',{name:'Peinture Raghibe'})
 fireEvent.change(screen.getByLabelText('الفريق'),{target:{value:'painting'}})
 fireEvent.click(screen.getByRole('button',{name:'عرض العمال المستحقين'}))
 fireEvent.change(screen.getByLabelText('الفريق'),{target:{value:'other'}})
 fireEvent.click(screen.getByRole('button',{name:'عرض العمال المستحقين'}))
 await screen.findByLabelText('اختيار New')
 resolveOld([row('Old')])
 await waitFor(()=>expect(screen.queryByLabelText('اختيار Old')).toBeNull())
})
it('formats real next-day evidence, threshold and outside-work clocks with seconds and no AM/PM',async()=>{
 const r=row('A')
 r.source.start='2026-11-13T06:56:12Z'
 r.source.end='2026-11-13T23:31:44Z'
 r.source.events=[{id:'real',device:'office-main',employee_no:'025',timestamp:r.source.end}]
 r.source.outside_work=[{participant_id:'ow',shared_start:'17:00',shared_end:'23:59:45'}]
 m.reviews.mockResolvedValue([r])
 const view=render(<ExtraDayOvertime />)
 await chooseTeam()
 expect(screen.getByText('07:56:12')).toBeTruthy()
 expect(screen.getByText('00:31:44')).toBeTruthy()
 expect(screen.getAllByText('00:00:00')[0]).toBeTruthy()
 expect(view.container.querySelector('time').textContent).toBe('2026-11-14 00:31:44')
 expect(view.container.textContent).toContain('17:00:00 → 23:59:45')
 expect(view.container.textContent).not.toMatch(/\b(?:AM|PM)\b/)
})
it('default includes Pending/Stale only; all-view bulk selection excludes approved/rejected/locked rows',async()=>{
 const rows=[row('A'),{...row('Stale'),status:'stale'},{...row('Approved'),status:'approved'},{...row('Rejected'),status:'rejected'},{...row('Locked'),locked:true}]
 m.reviews.mockResolvedValueOnce(rows).mockResolvedValue(rows.map(r=>['A','Stale'].includes(r.worker_id)?{...r,status:'approved'}:r))
 render(<ExtraDayOvertime />);await chooseTeam()
 expect(screen.getByLabelText('الحالة').value).toBe('pending')
 expect(screen.getByLabelText('اختيار Stale')).toBeTruthy()
 expect(screen.queryByLabelText('اختيار Approved')).toBeNull()
 expect(screen.queryByLabelText('اختيار Rejected')).toBeNull()
 fireEvent.change(screen.getByLabelText('الحالة'),{target:{value:'rejected'}})
 expect(screen.getByRole('button',{name:'رفض',exact:true}).disabled).toBe(true)
 fireEvent.change(screen.getByLabelText('الحالة'),{target:{value:'all'}})
 fireEvent.click(screen.getByRole('button',{name:'اختيار الكل الظاهر'}))
 for(const name of ['Approved','Rejected','Locked']){
   expect(screen.getByLabelText(`اختيار ${name}`).checked).toBe(false)
   expect(screen.getByLabelText(`اختيار ${name}`).disabled).toBe(true)
 }
 fireEvent.click(screen.getByRole('button',{name:'موافقة على المختارين'}))
 await waitFor(()=>expect(m.decide).toHaveBeenCalledWith(rows.slice(0,2),'approved'))
 await screen.findByText('تم حفظ القرارات بنجاح')
 expect(screen.getByRole('button',{name:'موافقة على المختارين'}).disabled).toBe(true)
})
it.skipIf(!process.env.DOUBLE_OT_APPROVED_AUDIT)('real 19 approved workers are hidden by default and read-only under Approved/All',async()=>{
 const approved=JSON.parse(readFileSync(process.env.DOUBLE_OT_APPROVED_AUDIT,'utf8'))
 expect(approved).toHaveLength(19)
 expect(approved.reduce((sum,r)=>sum+Number(r.review.approved_amount),0)).toBe(391500)
 m.reviews.mockResolvedValue(approved)
 const before=JSON.stringify(approved)
 render(<ExtraDayOvertime />)
 await screen.findByRole('option',{name:'Peinture Raghibe'})
 fireEvent.change(screen.getByLabelText('التاريخ'),{target:{value:'2026-11-12'}})
 fireEvent.change(screen.getByLabelText('الفريق'),{target:{value:'painting'}})
 fireEvent.click(screen.getByRole('button',{name:'عرض العمال المستحقين'}))
 await screen.findByText('لا توجد حالات مطابقة')
 expect(screen.queryAllByRole('checkbox')).toHaveLength(0)
 for(const status of ['approved','all']){
   fireEvent.change(screen.getByLabelText('الحالة'),{target:{value:status}})
   expect(screen.getAllByRole('checkbox')).toHaveLength(19)
   expect(screen.getAllByRole('checkbox').every(input=>input.disabled)).toBe(true)
   expect(screen.getAllByRole('button',{name:'موافقة',exact:true}).every(button=>button.disabled)).toBe(true)
   expect(screen.getByRole('button',{name:'اختيار الكل الظاهر'}).disabled).toBe(true)
   expect(screen.getByRole('button',{name:'موافقة على المختارين'}).disabled).toBe(true)
 }
 expect(m.decide).not.toHaveBeenCalled()
 expect(JSON.stringify(approved)).toBe(before)
})

it('distinguishes manual source and blocks zero wage approval but allows rejection',async()=>{
 const a=row('A');a.source.rule={session_settings:{mode:'manual_biometric_transfer',end:'17:30',tolerance:0}};a.source.daily_wage=0
 m.reviews.mockResolvedValue([a,row('B')]);render(<ExtraDayOvertime />);await chooseTeam()
 expect(screen.queryByText('17:30:00')).toBeNull()
 expect(screen.getAllByText('محول يدويًا من الإضافي').length).toBeGreaterThan(0)
 expect(screen.getByText('تأهل تلقائي — تجاوز منتصف الليل')).toBeTruthy()
 expect(screen.getByText('إعداد أجر اليوم غير مكتمل')).toBeTruthy()
 expect(screen.getAllByRole('button',{name:'موافقة',exact:true})[0].disabled).toBe(true)
 expect(screen.getAllByRole('button',{name:'رفض',exact:true})[0].disabled).toBe(false)
})
