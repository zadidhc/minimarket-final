import {describe,expect,it,vi} from 'vitest';
import {strFromU8,unzipSync} from 'fflate';
import {reportXlsx} from '../src/modules/reports/infrastructure/reportXlsx.js';
import {Reports,parseReport,REPORT_PAGE_SIZE,REPORT_EXPORT_MAX} from '../src/modules/reports/application/Reports.js';

describe('Reglas de consulta y exportación de reportes',()=>{
 it('escapa XML y los marcadores de texto de Excel sin generar fórmulas',()=>{
  const file=reportXlsx({title:'Operaciones',page:1,hasMore:false,
   columns:[{key:'name',label:'Producto & código',kind:'text'},{key:'amount',label:'Monto (PEN)',kind:'money'}],
   rows:[{name:'=<texto> & _x000D_',amount:'125.00'}]},'es');
  const archive=unzipSync(file);
  const sheet=strFromU8(archive['xl/worksheets/sheet1.xml']!);
  expect(sheet).toContain('Producto &amp; código');
  expect(sheet).toContain('=&lt;texto&gt; &amp; _x005F_x000D_');
  expect(sheet).toContain('<c r="B2" s="2" t="n"><v>125.00</v></c>');
  expect(sheet).not.toMatch(/<f[ >]/);
 });
 it('no exporta silenciosamente un resultado truncado',async()=>{
  const repo={rows:vi.fn().mockResolvedValue(Array.from({length:REPORT_EXPORT_MAX+1},(_,i)=>({id:String(i)})))};
  const service=new Reports(repo);
  await expect(service.read('1',parseReport({type:'inventory',page:'3'}),true)).rejects.toMatchObject({statusCode:422});
  expect(repo.rows).toHaveBeenCalledWith('1',expect.objectContaining({type:'inventory'}),REPORT_EXPORT_MAX+1,0);
 });
 it('pagina la consulta con un registro de lookahead y los mismos filtros',async()=>{
  const q=parseReport({type:'sales',from:'2026-01-01',to:'2026-01-11',branchId:'7',product:'QA',page:'2',segment:'NATURAL'});
  const repo={rows:vi.fn().mockResolvedValue(Array.from({length:REPORT_PAGE_SIZE+1},(_,i)=>({id:String(i)})))};
  const result=await new Reports(repo).read('1',q);
  expect(result.rows).toHaveLength(REPORT_PAGE_SIZE);
  expect(result).toMatchObject({page:2,hasMore:true,title:'Ventas'});
  expect(repo.rows).toHaveBeenCalledWith('1',q,REPORT_PAGE_SIZE+1,REPORT_PAGE_SIZE);
 });
});
