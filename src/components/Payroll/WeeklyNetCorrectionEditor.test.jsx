// @vitest-environment jsdom
import React from 'react'
import {it,expect,vi,afterEach} from 'vitest'
import {render,screen,fireEvent,waitFor,cleanup} from '@testing-library/react'
import Editor from './WeeklyNetCorrectionEditor'
afterEach(cleanup)
const line={worker:{id:'w',full_name:'Worker'},currency:'CDF',finalAmount:50000,weeklyNetCorrectionAmount:0}
it('saves an explicit signed amount and reason without editing sources',async()=>{
 const save=vi.fn().mockResolvedValue(),close=vi.fn()
 render(<Editor line={line} week="2026-11-30" onSave={save} onClose={close}/>)
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'25000'}})
 fireEvent.change(screen.getByLabelText('Reason'),{target:{value:'Accounting correction'}})
 fireEvent.click(screen.getAllByRole('button')[0])
 await waitFor(()=>expect(save).toHaveBeenCalledWith(25000,'Accounting correction'))
 expect(close).toHaveBeenCalled()
})
it('blocks a negative result and cancellation requires a reason',()=>{
 const save=vi.fn()
 render(<Editor line={line} week="2026-11-30" onSave={save} onClose={()=>{}}/>)
 fireEvent.change(screen.getByLabelText('Direction'),{target:{value:'-1'}})
 fireEvent.change(screen.getByLabelText('Amount'),{target:{value:'60000'}})
 expect(screen.getAllByRole('button')[0].disabled).toBe(true)
 fireEvent.click(screen.getAllByRole('button')[1])
 expect(save).not.toHaveBeenCalled();expect(screen.getByRole('alert')).toBeTruthy()
})
