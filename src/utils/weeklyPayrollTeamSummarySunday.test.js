import {expect,it} from 'vitest'
import {weeklyPayrollTeamSummary} from './weeklyPayrollTeamSummary.js'
it('main payroll team summary excludes Sunday and keeps approved Double OT visible',()=>{
 const groups=[
 {id:'cleaner',name:'Cleaner',lines:[{currency:'CDF',attendanceWage:655500,transportAmount:0,overtimeAmount:0,extraDayAmount:0,sundayCarryAmount:146000,finalAmount:801500}]},
 {id:'delivery',name:'Livraison',lines:[{currency:'CDF',attendanceWage:1080500,transportAmount:10000,overtimeAmount:33110,extraDayAmount:0,sundayCarryAmount:133000,finalAmount:1256610}]},
 {id:'paint',name:'Peinture fixture',lines:[{currency:'CDF',attendanceWage:1000,transportAmount:50,overtimeAmount:100,extraDayAmount:500,sundayCarryAmount:200,finalAmount:1850}]},
 ]
 const before=JSON.stringify(groups),result=weeklyPayrollTeamSummary(groups)
 expect(result.rows[0].byCurrency.CDF.total).toBe(655500)
 expect(result.rows[1].byCurrency.CDF.total).toBe(1123610)
 expect(result.rows[2].byCurrency.CDF).toMatchObject({doubleOvertime:500,total:1650})
 expect(result.totals.byCurrency.CDF.total).toBe(1780760)
 expect(JSON.stringify(groups)).toBe(before)
})
