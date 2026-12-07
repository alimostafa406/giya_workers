// Sunday presentation only: print the live filtered report, never recalculate it.
export const sundayPayrollPrintCss = `
@page{size:A4 landscape;margin:7mm}
*{box-sizing:border-box}
html,body{margin:0;padding:0;width:100%;max-width:none;min-width:0;height:auto}
body{font-family:Arial,Tahoma,sans-serif;color:#172033;font-size:10pt;line-height:1.3;-webkit-print-color-adjust:exact;print-color-adjust:exact}
.sunday-report{display:block;width:100%;max-width:none}
.sunday-report-heading{margin:0 0 3mm;padding-bottom:2mm;border-bottom:1px solid #94a3b8}
.sunday-report-heading h2{font-size:15pt;margin:0 0 1mm;font-weight:800}
.sunday-report-heading p{margin:1mm 0;font-size:9.5pt}
.sunday-team{margin:0 0 4mm;padding:0;break-inside:auto;page-break-inside:auto}
.sunday-team>header{background:#f1f5f9;border:1px solid #cbd5e1;border-radius:2mm;padding:2mm 3mm;margin:0 0 1mm;break-after:avoid;page-break-after:avoid}
h2{font-size:12pt;font-weight:800;margin:0;break-after:avoid;page-break-after:avoid}
.surface-card{border:0;box-shadow:none;background:transparent}
.overflow-x-auto{overflow:visible!important;width:100%;max-width:none;min-width:0}
table{width:100%;max-width:none;min-width:0;table-layout:fixed;border-collapse:collapse;margin:0}
th,td{border:1px solid #94a3b8;padding:1.6mm 1.2mm;font-size:9.5pt;line-height:1.25;text-align:center;vertical-align:middle;overflow-wrap:break-word}
th:first-child,td:first-child{text-align:start}
thead{display:table-header-group;background:#f1f5f9}
thead th{font-weight:800;font-size:9pt}
tr{break-inside:avoid;page-break-inside:avoid}
tfoot{display:table-row-group;background:#e2e8f0;font-weight:800;break-inside:avoid}
tfoot th,tfoot td,.sunday-grand tbody th,.sunday-grand tbody td{font-weight:800;border-top:2px solid #64748b;background:#e2e8f0}
small{display:block;font-size:8.5pt;line-height:1.25;margin-top:.5mm;color:#475569}
bdi,[dir="ltr"]{unicode-bidi:isolate}td bdi{white-space:nowrap}
[role="note"]{font-size:9pt;margin:2mm 0}
.sunday-grand{margin:3mm 0 0;padding:0;break-inside:avoid;page-break-inside:avoid}
.sunday-grand>h2{margin-bottom:2mm}
button,input,select,textarea,nav,[hidden],[data-payroll-edit-controls]{display:none!important}
`
export function cloneSundayPayrollReport(element) {
 const content=element.cloneNode(true)
 // An in-progress editor prints its last committed display, never the unsaved draft.
 content.querySelectorAll('[data-inline-print]').forEach(node=>node.replaceWith(document.createTextNode(node.getAttribute('data-inline-print'))))
 content.querySelectorAll('button,a').forEach(node=>node.replaceWith(...node.childNodes))
 content.querySelectorAll('input,select,textarea,nav,[data-payroll-edit-controls]').forEach(node=>node.remove())
 content.querySelectorAll('table').forEach(table=>{table.removeAttribute('class');table.querySelectorAll('[class]').forEach(node=>node.removeAttribute('class'))})
 return content
}
