// @vitest-environment jsdom
import {describe,it,expect} from 'vitest'
import {cloneSundayPayrollReport,sundayPayrollPrintCss} from './sundayPayrollPrint'

describe('Sunday live report printing',()=>{
 it('preserves report order, rows, statuses and committed inline values without changing the screen',()=>{
  const report=document.createElement('div')
  report.innerHTML='<header>Sunday 2026-12-06</header><article class="sunday-team"><header>Team</header><table class="screen"><colgroup><col style="width:20%"></colgroup><thead><tr><th>Worker</th></tr></thead><tbody><tr><td><button>Worker name</button><small>Pending</small><input data-inline-print="08:05" value="09:00"></td></tr></tbody><tfoot><tr><td>CDF 40,000.00</td></tr></tfoot></table></article><p role="note">Missing wage</p><section class="sunday-grand">Grand CDF 40,000.00</section>'
  const original=report.innerHTML,printed=cloneSundayPayrollReport(report)
  expect(printed.textContent).toBe('Sunday 2026-12-06TeamWorkerWorker namePending08:05CDF 40,000.00Missing wageGrand CDF 40,000.00')
  expect(printed.querySelector('input,button')).toBeNull()
  expect(printed.querySelector('col').style.width).toBe('20%')
  expect(printed.querySelector('table').hasAttribute('class')).toBe(false)
  expect(report.innerHTML).toBe(original)
 })
 it('uses independent landscape styles with normal pagination and repeated headers',()=>{
  expect(sundayPayrollPrintCss).toContain('A4 landscape')
  expect(sundayPayrollPrintCss).toContain('display:table-header-group')
  expect(sundayPayrollPrintCss).not.toMatch(/break-before\s*:\s*page/)
  expect(sundayPayrollPrintCss).toContain('text-align:start')
 })
})
