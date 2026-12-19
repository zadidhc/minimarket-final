# Reportes operativos (CU-08 / RF-20)

Disponible en **Reportes** para administradores con el permiso `dashboard:view`.
La sucursal se selecciona en el encabezado común. Si no se selecciona ninguna,
se consultan únicamente las sucursales del negocio del administrador.

| Reporte | Registros | Periodo | Filtro de producto |
| --- | --- | --- | --- |
| Ventas | Líneas de ventas completadas, con subtotal, IGV y total | Fecha de venta | Código interno o nombre |
| Inventario | Existencias actuales, mínimo y costo promedio | No aplica | Código interno o nombre |
| Caja | Turnos, efectivo inicial, aplicado, esperado y contado | Fecha de apertura | No aplica |
| Abastecimiento | Líneas de mercadería por estado y proveedor | Registro de entrada | Código interno o nombre |
| Transferencias | Líneas por estado; la sucursal puede ser origen o destino | Registro de transferencia | Código interno o nombre |

Las fechas seleccionadas son inclusivas en **America/Lima**. Venta y abastecimiento se
presentan por línea: un filtro de producto no suma el importe de otros productos.
En caja se suma solo el efectivo aplicado de ventas completadas, no lo recibido antes
del vuelto y no los medios electrónicos. El segmento de venta no expone el documento
del cliente. Los RUC ambiguos o inválidos van a **Por verificar**; el reporte no consulta
SUNAT ni acredita una verificación fiscal.

Las descargas **PDF** y **Excel (.xlsx)** usan los mismos filtros y columnas de la
consulta, sobre los datos disponibles al solicitar cada archivo. Incluyen todas las
filas del filtro, no solo la página actual. Más de 2 000 registros exige acotar filtros:
no se exporta un archivo truncado. Los números de Excel se guardan como celdas numéricas
y el texto operacional como texto, nunca como fórmula ni enlace.

El generador escribe [Open XML SpreadsheetML](https://learn.microsoft.com/en-us/office/open-xml/spreadsheet/structure-of-a-spreadsheetml-document)
con compresión de [fflate](https://github.com/101arrowz/fflate), y genera PDF con
[PDFKit](https://pdfkit.org/docs/getting_started.html). No analiza archivos de Excel
recibidos. Los reportes no son comprobantes.

Pruebas: `backend/tests/reports-domain.test.ts` y `backend/tests/reports.postgres.test.ts`.
La prueba HTTP requiere un PostgreSQL temporal con los seeds del repositorio,
`RECEIPTS_IT_DATABASE_URL` y la contraseña de prueba `DEV_SEED_PASSWORD`.
