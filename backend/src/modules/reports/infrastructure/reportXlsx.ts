import {strToU8,zipSync} from 'fflate';
import {reportCell,type Column,type ReportLocale,type ReportResult,type ReportRow} from '../application/Reports.js';

const main='http://schemas.openxmlformats.org/spreadsheetml/2006/main';
const office='http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const rel='http://schemas.openxmlformats.org/package/2006/relationships';
const types='http://schemas.openxmlformats.org/package/2006/content-types';
const e='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
const style:Partial<Record<Column['kind'],number>>={money:2,number:3,cost:4};

function esc(value:string){
 const valid=Array.from(value,ch=>{
  const n=ch.codePointAt(0)!;
  // Exclude code points illegal in XML 1.0, and represent operational controls as spaces.
  return n<32||(n>=0xd800&&n<=0xdfff)||n===0xfffe||n===0xffff?' ':ch;
 }).join('');
 // ST_Xstring lexical escapes such as "_x000D_" may appear literally in product names.
 return valid.replace(/_x[\da-f]{4}_/gi,match=>'_x005F_'+match.slice(1))
  .replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'}[ch]!));
}
function letter(index:number){
 let s='',n=index+1;
 for(;n>0;n=Math.floor((n-1)/26))s=String.fromCharCode(65+(n-1)%26)+s;
 return s;
}
const text=(id:string,value:string,heading=false)=>
 `<c r="${id}"${heading?' s="1"':''} t="inlineStr"><is><t xml:space="preserve">${esc(value)}</t></is></c>`;
function cell(c:Column,row:ReportRow,id:string,locale:ReportLocale){
 const value=row[c.key], format=style[c.kind];
 if(value==null)return '';
 if(format!==undefined&&/^-?\d+(?:\.\d+)?$/.test(value)&&Number.isFinite(Number(value)))
  return `<c r="${id}" s="${format}" t="n"><v>${value}</v></c>`;
 // Never emit a formula, a hyperlink, a macro, an external relationship or an arbitrary zip member.
 return text(id,reportCell(c,row,locale));
}
function worksheet(report:ReportResult,locale:ReportLocale){
 const cols=report.columns.map((col,i)=>{
  const width=Math.min(39,Math.max(col.kind==='text'?20:15,col.label.length+4));
  return `<col min="${i+1}" max="${i+1}" width="${width}" customWidth="1"/>`;
 }).join('');
 const header=report.columns.map((c,i)=>text(letter(i)+'1',c.label,true)).join('');
 const rows=report.rows.map((r,n)=>`<row r="${n+2}">${report.columns.map((c,i)=>cell(c,r,letter(i)+(n+2),locale)).join('')}</row>`).join('');
 return `${e}<worksheet xmlns="${main}"><dimension ref="A1:${letter(report.columns.length-1)}${report.rows.length+1}"/>
 <sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView></sheetViews>
 <cols>${cols}</cols><sheetData><row r="1">${header}</row>${rows}</sheetData></worksheet>`;
}
const layout=`${e}<styleSheet xmlns="${main}">
 <numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.000"/><numFmt numFmtId="166" formatCode="#,##0.0000"/></numFmts>
 <fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Calibri"/></font></fonts>
 <fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF1E293B"/><bgColor indexed="64"/></patternFill></fill></fills>
 <borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>
 <cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>
 <cellXfs count="5"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/>
  <xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/></cellXfs>
 <cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** Write-only, single-sheet OpenXML package. The runtime never opens incoming spreadsheets. */
export function reportXlsx(report:ReportResult,locale:ReportLocale):Buffer{
 const title=report.title.replace(/[\\/:?*\[\]]/g,' ').trim().slice(0,31)||'Report';
 const parts:Record<string,string>={
  '[Content_Types].xml':`${e}<Types xmlns="${types}"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>
   <Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
  '_rels/.rels':`${e}<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
  'xl/workbook.xml':`${e}<workbook xmlns="${main}" xmlns:r="${office}"><bookViews><workbookView activeTab="0"/></bookViews><sheets><sheet name="${esc(title)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
  'xl/_rels/workbook.xml.rels':`${e}<Relationships xmlns="${rel}"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
  'xl/styles.xml':layout,
  'xl/worksheets/sheet1.xml':worksheet(report,locale),
 };
 return Buffer.from(zipSync(Object.fromEntries(Object.entries(parts).map(([name,xml])=>[name,strToU8(xml)])),{level:6}));
}
