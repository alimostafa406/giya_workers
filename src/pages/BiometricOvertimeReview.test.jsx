// @vitest-environment jsdom
import React from 'react'
import { afterEach,expect,it,vi } from 'vitest'
import { cleanup,fireEvent,render,screen,waitFor } from '@testing-library/react'
import BiometricOvertimeReview from './BiometricOvertimeReview'
globalThis.React=React
const mock=vi.hoisted(()=>({load:vi.fn(),decide:vi.fn(),transfer:vi.fn()}))
vi.mock('../api/biometricOvertimeReviewApi',()=>({getBiometricOvertimeReviews:mock.load,decideBiometricOvertime:mock.decide,transferBiometricToExtraDay:mock.transfer}))
vi.mock('../utils/attendanceOperationalGate',()=>({kinshasaClock:()=>({date:'2026-10-23'})}))
const fixture=()=>['Weekly','Monthly'].map((name,i)=>({worker:{id:name,full_name:name,employee_code:String(i+1),team_id:'t',team_name:'Team',payment_type:i?'monthly':'weekly',is_active:true,staff_classification:'normal'},attendance:{id:name,worker_id:name,attendance_date:'2026-10-23',status:'present',attendance_source:'biometric',check_in:'08:00:00',check_out:'19:30:00',updated_at:'v'},source_fingerprint:'fp',review:null,locked:false}))
afterEach(()=>{cleanup();vi.clearAllMocks()})
it.each([false,true])('both review/report routes hide pending Double OT from row and bulk actions (report=%s)',async(reportMode)=>{
 const rows=fixture();rows[0].extra_day_review_blocked=true;mock.load.mockResolvedValue(rows)
 render(<BiometricOvertimeReview {...(reportMode?{report:{date:'2026-10-23',rows:[],title:'Daily OT'}}:{})}/> )
 await screen.findByRole('checkbox',{name:'Monthly'})
 expect(screen.queryByRole('checkbox',{name:'Weekly'})).toBeNull()
 fireEvent.click(screen.getByRole('button',{name:'اختيار الكل'}));fireEvent.click(screen.getByRole('button',{name:'موافقة على المحددين'}))
 await waitFor(()=>expect(mock.decide).toHaveBeenCalledOnce())
 expect(mock.decide.mock.calls[0][1].map(r=>r.worker.id)).toEqual(['Monthly'])
})
it.each(['approved','rejected'])('visible bulk %s reviews both weekly and monthly workers; real time values stay unchanged',async(decision)=>{
 const rows=fixture(),before=JSON.stringify(rows);mock.load.mockResolvedValue(rows);mock.decide.mockResolvedValue([])
 render(<BiometricOvertimeReview />)
 await screen.findByRole('checkbox',{name:'Monthly'})
 expect(screen.getAllByText('2h30')).toHaveLength(2)
 fireEvent.click(screen.getByRole('button',{name:'اختيار الكل'}))
 fireEvent.click(screen.getByRole('button',{name:decision==='approved'?'موافقة على المحددين':'رفض المحددين'}))
 await waitFor(()=>expect(mock.decide).toHaveBeenCalledWith('2026-10-23',expect.arrayContaining(rows.map((r)=>expect.objectContaining(r))),decision))
 expect(JSON.stringify(rows)).toBe(before)
})
it('stale evidence is pending and locked rows cannot be approved; date navigation loads requested day',async()=>{
 const rows=fixture();rows[0].review={decision:'approved',minutes:60,source_fingerprint:'old',version:1};rows[1].locked=true
 mock.load.mockResolvedValue(rows);render(<BiometricOvertimeReview />)
 await screen.findByText('تغير دليل البصمة — يلزم إعادة المراجعة')
 expect(screen.getByRole('checkbox',{name:'Monthly'}).disabled).toBe(true)
 fireEvent.click(screen.getByRole('button',{name:'اليوم السابق'}))
 await waitFor(()=>expect(mock.load).toHaveBeenLastCalledWith('2026-10-22'))
})
it('empty and API errors render; failed decisions retain visible error after reload',async()=>{
 mock.load.mockRejectedValue(new Error('Read failed'));render(<BiometricOvertimeReview />)
 expect(await screen.findByRole('alert')).toBeTruthy();cleanup()
 mock.load.mockResolvedValue(fixture());mock.decide.mockRejectedValue(new Error('Biometric evidence changed'))
 render(<BiometricOvertimeReview />);await screen.findByRole('checkbox',{name:'Weekly'})
 fireEvent.click(screen.getAllByRole('button',{name:'موافقة',exact:true})[0])
 await waitFor(()=>expect(screen.getByRole('alert').textContent).toContain('Biometric evidence changed'))
})

it.each([false,true])('manual %s transfer requires confirmation, reloads canonical data and never approves payroll',async bulk=>{
 const data=fixture(),before=JSON.stringify(data)
 mock.load.mockResolvedValueOnce(data).mockResolvedValue(data.map(r=>({...r,extra_day_review_blocked:true,full_day_transfer:{decision:'pending'}})))
 mock.transfer.mockImplementation(async(date,rows)=>rows.map(r=>({worker_id:r.worker.id,work_date:date,status:'pending'})))
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(false)
 render(<BiometricOvertimeReview />)
 await screen.findByRole('checkbox',{name:'Weekly'})
 expect(mock.transfer).not.toHaveBeenCalled()
 const label=bulk?'تحويل المحددين إلى يوم إضافي كامل':'تحويل إلى يوم إضافي كامل'
 if(bulk){fireEvent.click(screen.getByRole('checkbox',{name:'Weekly'}));fireEvent.click(screen.getByRole('checkbox',{name:'Monthly'}))}
 fireEvent.click(screen.getAllByRole('button',{name:label})[0])
 expect(mock.transfer).not.toHaveBeenCalled()
 confirm.mockReturnValue(true)
 fireEvent.click(screen.getAllByRole('button',{name:label})[0])
 await waitFor(()=>expect(mock.transfer).toHaveBeenCalledOnce())
 expect(mock.transfer.mock.calls[0][1]).toHaveLength(bulk?2:1)
 await waitFor(()=>expect(screen.queryByRole('checkbox',{name:'Weekly'})).toBeNull())
 expect(mock.decide).not.toHaveBeenCalled()
 expect(JSON.stringify(data)).toBe(before)
 expect(screen.getByRole('link',{name:'مراجعة اليوم الإضافي الكامل'}).getAttribute('href')).toContain('/attendance/double-overtime-review')
 confirm.mockRestore()
})

it('never announces transfer success when the RPC does not persist a canonical destination',async()=>{
 mock.load.mockResolvedValue(fixture());mock.transfer.mockResolvedValue([])
 const confirm=vi.spyOn(window,'confirm').mockReturnValue(true)
 render(<BiometricOvertimeReview />)
 await screen.findByRole('checkbox',{name:'Weekly'})
 fireEvent.click(screen.getAllByRole('button',{name:'تحويل إلى يوم إضافي كامل'})[0])
 await screen.findByRole('alert')
 expect(screen.getByRole('checkbox',{name:'Weekly'})).toBeTruthy()
 expect(mock.decide).not.toHaveBeenCalled()
 confirm.mockRestore()
})
