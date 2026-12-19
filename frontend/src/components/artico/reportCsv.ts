/** Serializa como texto las celdas que una hoja de cálculo podría interpretar al importar un CSV. */
export function quoteReportCell(value:unknown):string{
  let text=value==null?'':String(value);
  if(typeof value!=='number'&&(/^[\t\r\n]/u.test(text)||/^\s*[=+\-@]/u.test(text)))text="'"+text;
  return '"'+text.replace(/"/g,'""')+'"';
}
