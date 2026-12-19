# Hallazgos pendientes y prioridades

No introducir cambios de comportamiento como refactorizaciones silenciosas.

| Prioridad | Observación / necesidad | Próxima acción |
|---|---|---|
| Alta | AuthService valida estado de cuenta/rol al iniciar sesión, pero authenticate verifica el token sin consultar el estado actual. | Definir revocación o revalidación e incluir pruebas de cuentas inactivas con token preexistente. Cambia política de sesión: acordarlo antes. |
| Alta | Paginación admite fracciones por el contrato histórico; pueden resultar inadecuadas para los repositorios de BD. | Acordar si rechazar con 400 o normalizar enteros y probar contra PostgreSQL. No cambiar semántica en este lote. |
| Alta | Recepción de productos con vencimiento aún está explícitamente bloqueada. | Implementar lotes conforme al DDL y prototipo, con transacciones y pruebas; no afirmar cobertura actual del flujo completo. |
| Media | Fetch y manejo de sesión/errores se repiten en varios componentes. | Diseñar adaptador HTTP común con pruebas para 401, errores inline, respuesta no JSON, archivos y abortos. Evitar migración ciega. |
| Media | Error inesperado de parser JSON termina en handler genérico; requiere acordar respuesta de entrada inválida. | Prueba de contrato con cuerpo malformado y cambio separado a status apropiado. |
| Media | Validación de usuario y de teléfono están repartidas entre capas; username es único según esquema. | Mantener validación en cliente y servidor; no confundir réplica intencional de reglas con duplicación accidental. No alterar parámetros de puerto solo por diagnósticos noUnused. |
| Media | tsc con flags de no-unused detectó tres parámetros backend no usados en adaptadores de usuarios. | Revisar semántica de alcance y contrato antes de eliminar/renombrar; el chequeo normal pasa. |
| Media | No se midieron métricas por ESLint, Prettier ni jscpd. | Instalar en rama de calidad con versiones fijadas y medir línea base antes de establecer umbrales. No aplicar reformat masivo ni inventar porcentajes. |
| Alta | Pruebas PostgreSQL, ejecución CI y comprobación accesible en navegador pendientes del entorno. | Ejecutar script aislado, verificar Actions y auditar pantallas; conservar evidencias. |
| Alta | Faltan funciones operativas para alcance final. | Inventariar CU y RF pendientes antes de implementar ventas/POS, turnos de caja, transferencias, lotes/mermas y comprobantes. No declarar cubiertos por este parche. |

Secuencia sugerida: verificar este lote, integrar y congelar estándar; durante el avance funcional ejecutar pruebas nuevas y reutilizar componentes. No cambiar la versión anterior entregada al profesor ni el repositorio anterior.
