# Sesiones por inactividad (RNF-10)

En una base **existente**, aplicar `03-auth-session-activity.sql` antes de iniciar el backend de esta versión, con un usuario de despliegue autorizado. La creación es aditiva e idempotente: no modifica usuarios, turnos, ventas ni registros históricos. En instalaciones nuevas se aplica `db/init/04-auth-session-activity.sql` al inicializar PostgreSQL. Aplicar los parches a la base correspondiente, no borrar/recrear volúmenes de producción.

`auth_sessions(session_id, user_id, last_seen_at, expires_at)` registra un UUID de sesión, referencia de usuario, último acceso autenticado y tope absoluto. No almacena el token portador ni cambia el esquema de contraseñas. El portador anterior a la migración no trae identificador de actividad: sus usuarios deben volver a iniciar sesión una vez después del despliegue. En modo memoria el registro vive solo en el proceso para demostración/pruebas.

Cada solicitud protegida válida comprueba la identidad actual, aplica el límite de **30 minutos sin una solicitud autenticada** y actualiza el reloj en una sola operación PostgreSQL. El sondeo de salud es público y no prorroga una sesión. El límite absoluto existente sigue vigente; cerrar sesión elimina ese registro sin cerrar otras sesiones del usuario. El reloj es del servidor, no de la pestaña.

La aplicación no ejecuta mantenimiento destructivo en producción. Si se define un trabajo de mantenimiento de infraestructura, puede eliminar filas cuyo tope absoluto ya venció previa revisión operativa; no altera el plazo de ningún token vigente ni es condición para rechazar una sesión caducada.
