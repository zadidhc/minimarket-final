import PDFDocument from 'pdfkit';
import {reportCell,type Column,type ReportLocale,type ReportResult} from '../application/Reports.js';
export {reportXlsx} from './reportXlsx.js';

const numberFormat:Partial<Record<Column['kind'],string>>={money:'#,##0.00',number:'#,##0.000',cost:'#,##0.0000'};
export async function reportPdf(report:ReportResult,locale:ReportLocale):Promise<Buffer>{
 const doc=new PDFDocument({size:'A4',layout:'landscape',margin:32,autoFirstPage:false,lang:locale==='en'?'en-PE':'es-PE',
  displayTitle:true,info:{Title:report.title}});
 const result=new Promise<Buffer>((resolve,reject)=>{
  const chunks:Buffer[]=[];
  doc.on('data',(chunk:Buffer)=>chunks.push(chunk));
  doc.once('error',reject);
  doc.once('end',()=>resolve(Buffer.concat(chunks)));
 });
 try{
  const margin=32, cellPadding=4;
  const weights=report.columns.map(c=>c.key==='product'||c.key==='supplier'?2:c.kind==='date'?1.35:c.kind==='text'?1.12:1);
  let widths:number[]=[],y=margin;
  function row(labels:string[],header=false){
   doc.font(header?'Helvetica-Bold':'Helvetica').fontSize(header?9:8.5);
   const height=Math.max(...labels.map((label,i)=>doc.heightOfString(label,{width:widths[i]!-cellPadding*2})))+cellPadding*2;
   if(!header&&y+height>doc.page.height-margin)page();
   doc.font(header?'Helvetica-Bold':'Helvetica').fontSize(header?9:8.5);
   let x=margin;
   labels.forEach((label,i)=>{
    const w=widths[i]!;
    doc.rect(x,y,w,height).fillAndStroke(header?'#1e293b':'#ffffff','#cbd5e1');
    const align=!header&&numberFormat[report.columns[i]!.kind]?'right':'left';
    doc.fillColor(header?'#ffffff':'#0f172a').text(label,x+cellPadding,y+cellPadding,{width:w-cellPadding*2,align});
    x+=w;
   });
   y+=height;
  }
  function page(){
   doc.addPage();
   const area=doc.page.width-margin*2;
   const totalWeight=weights.reduce((a,b)=>a+b,0);
   widths=weights.map(w=>area*w/totalWeight);
   doc.fillColor('#0f172a').font('Helvetica-Bold').fontSize(17).text(report.title,margin,margin,{width:area});
   doc.font('Helvetica').fontSize(9).text(locale==='en'?'Operational report · PEN · America/Lima':'Reporte operativo · PEN · America/Lima',margin,54,{width:area});
   y=70;row(report.columns.map(c=>c.label),true);
  }
  page();
  if(report.rows.length===0)doc.fillColor('#0f172a').font('Helvetica').fontSize(9).text(locale==='en'?'No records match these filters.':'No hay registros para estos filtros.',margin,y+8);
  for(const r of report.rows)row(report.columns.map(c=>reportCell(c,r,locale).replace(/[\u0000-\u001F\u007F]/g,' ')));
  doc.end();
 }catch(error){doc.destroy(error as Error);}
 return result;
}
