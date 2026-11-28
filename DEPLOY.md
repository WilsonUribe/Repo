# Despliegue: Netlify (front) + Render (API) + MongoDB Atlas (datos)

> **Estado:** el código y la configuración están listos, pero **nada está desplegado todavía**: crear las cuentas, el clúster y los servicios requiere tus credenciales. Siguiendo esta guía (≈30–40 min) obtienes las URLs. Tabla para anotarlas al final.

## 1. Arquitectura

```
Navegador ──HTTPS──> Netlify (front estático, PWA)
    │
    └──HTTPS + CORS──> Render (API Node/Express, puerto $PORT)
                           │  mongodb+srv (TLS, usuario mínimo, IP permitidas)
                           └──> MongoDB Atlas (base gestor_tareas, colección tareas)
```

## 2. Variables de entorno (ningún secreto en Git)

| Variable | Dónde | Valor | Secreto |
|---|---|---|---|
| `MONGODB_URI` | Render | Cadena `mongodb+srv://...` del usuario `gestor_app` | **Sí** |
| `MONGODB_DB` | Render | `gestor_tareas` | No |
| `CORS_ORIGINS` | Render | URL del front sin `/` final, p. ej. `https://tu-sitio.netlify.app` (varias, separadas por coma) | No |
| `METRICS_TOKEN` | Render | Lo genera Render; protege `/api/metrics` | **Sí** |
| `PORT` | Render | Lo inyecta la plataforma; la API lo lee | No |
| `NODE_ENV` | Render | `production` (la API falla al arrancar si falta `MONGODB_URI` o `CORS_ORIGINS`) | No |
| `RATE_LIMIT_PER_MIN` | Render (opcional) | Por defecto 300 por IP | No |
| `VITE_API_URL` | Netlify | `https://TU-API.onrender.com/api` (se incrusta en el build) | No |
| `MONGODB_URI_BACKUP` | GitHub Secrets | Cadena del usuario `gestor_backup` (solo lectura) | **Sí** |

Los archivos `.env` están en `.gitignore`; solo se versionan los `.env.example`.

## 3. MongoDB Atlas

1. Crea cuenta, **Project** `gestor-tareas` y un clúster. Región cercana a Render (p. ej. AWS Oregón si usas `region: oregon`).
2. **Database Access → Add New Database User**
   - `gestor_app`: contraseña autogenerada (guárdala). En *Database User Privileges* usa **Specific Privileges** → rol `readWrite` sobre la base `gestor_tareas` (no dejes el rol por defecto sobre cualquier base). En *Restrict Access* limítalo a tu clúster.
   - `gestor_backup`: rol `read` sobre `gestor_tareas` (solo para el respaldo).
   - Endurecimiento opcional: rol personalizado con solo `find`, `insert`, `update`, `remove` sobre `gestor_tareas.tareas`; entonces crea los índices a mano, porque la API los crea al arrancar y necesita permiso `createIndex`.
3. **Network Access (reglas de acceso):** no uses `0.0.0.0/0`. En Render abre el servicio → **Connect → Outbound** y copia los rangos CIDR de tu región; agrégalos a la *IP Access List* de Atlas. Render comparte esos rangos con otros servicios de la región, por eso la contraseña fuerte y el usuario mínimo siguen siendo necesarios. Para pruebas locales agrega tu IP como entrada **temporal** (caduca sola) y bórrala después.
4. **Cadena de conexión:** *Connect → Drivers* → copia la cadena `mongodb+srv://...`, sustituye usuario y contraseña (codifica con porcentaje los caracteres especiales). Se pega solo en el panel de Render.
5. **Respaldo** (según el nivel del clúster):

| Nivel | Respaldo | Qué hacer |
|---|---|---|
| M0 (gratis) | **Atlas no ofrece respaldo nativo** | Activa `.github/workflows/backup.yml` (mongodump diario, 14 días). Secreto `MONGODB_URI_BACKUP`. Repo privado. |
| Flex | Snapshots diarios automáticos, se conservan 8; sin snapshots a demanda ni restauración a un instante | Nada que configurar; restaura desde *Backup → Snapshots*. |
| M10+ | Cloud Backup completo (programado, a demanda, punto en el tiempo) | Actívalo en el clúster. |

## 4. Repositorio, CI y despliegue reproducible

```powershell
git init; git add .; git commit -m "Despliegue"      # repo PRIVADO en GitHub
npm install                                           # genera package-lock.json (raíz)
npm --prefix api install                              # genera api/package-lock.json
npm --prefix api test                                 # pruebas
npm --prefix api run perf                             # carga local
npm run build; npm run check:bundle                   # build y presupuesto del front
```
Sube los dos `package-lock.json`: la CI usa `npm ci`.

**Flujo:** `push` a `main` → GitHub Actions (`ci.yml`): pruebas de la API, prueba de carga, `npm audit`, build del front y presupuesto de JS → si pasa, Render despliega la API (`autoDeployTrigger: checksPass`) y Netlify construye el front desde el mismo commit. Render solo enruta tráfico a la nueva versión cuando `/api/health` responde 200.

### Render (API)
New → **Blueprint** → elige el repo (lee `render.yaml`). Completa `MONGODB_URI` y `CORS_ORIGINS` (si aún no tienes la URL del front, pon un valor provisional y corrígelo en el paso siguiente). Prueba `https://TU-API.onrender.com/api/health`. Los servicios gratuitos se duermen tras un rato sin tráfico: la primera petición puede tardar.

### Netlify (front)
Add new site → Import from Git. Lee `netlify.toml` (comando, carpeta, redirección SPA y cabeceras). En *Environment variables* define `VITE_API_URL`. Despliega, copia la URL y **vuelve a Render**: `CORS_ORIGINS=https://TU-SITIO.netlify.app`, guarda (reinicia el servicio).

### Verificación posterior
```powershell
$env:API_URL="https://TU-API.onrender.com/api"; $env:FRONT_URL="https://TU-SITIO.netlify.app"
npm --prefix api run smoke
```
Comprueba HTTPS, salud con BD, CORS permitido y bloqueado, `/metrics` privado, rutas SPA, manifest y `sw.js` sin caché larga.

## 5. HTTPS, health check y logs
- **HTTPS:** certificados y redirección automáticos en Render y Netlify. Además: HSTS (cabecera en Netlify y `helmet` en la API), `trust proxy` para respetar el proxy de la plataforma.
- **Health check:** `GET /api/health` → `200 {"status":"ok","db":"up"}` o `503` si Atlas no responde. Render lo usa como `healthCheckPath`.
- **Logs:** la API escribe una línea JSON por petición (`method`, `path`, `status`, `ms`) y por evento (arranque, errores). No se registran la cadena de conexión, el cuerpo ni la búsqueda. Consúltalos en Render → *Logs*; los de build del front, en Netlify → *Deploys*.

## 6. Métricas y pruebas de rendimiento
1. **Carga de la API** (`npm --prefix api run perf`, autocannon): rps, p50 y p99 de `/health` y `/tasks`; falla con p99 > 250 ms, rps < 300 o cualquier error. Contra producción: `$env:TARGET_URL="https://TU-API.onrender.com/api"` (ritmo reducido; umbral p99 1500 ms).
2. **Presupuesto del front** (`npm run check:bundle`): JS total comprimido ≤ 120 KB.
3. **Métricas en vivo:** `GET /api/metrics` con `Authorization: Bearer <METRICS_TOKEN>` → peticiones, 5xx, p50/p95/p99 y memoria.
4. **Lighthouse** (DevTools sobre la URL publicada): rendimiento, accesibilidad y buenas prácticas. Anota los resultados reales.

## 7. Estrategia de reversión
| Capa | Cómo revertir | Tiempo |
|---|---|---|
| Front (Netlify) | *Deploys* → elige un despliegue anterior → **Publish deploy** (los despliegues son atómicos) | segundos |
| API (Render) | Servicio → *Events/Deploys* → despliegue anterior bueno → **Rollback**. Si el nuevo no pasa el health check, Render nunca le envía tráfico | minutos |
| Código | `git revert <commit>` y `push`: la CI vuelve a validar | minutos |
| Datos | Flex/M10+: *Backup → Snapshots → Restore* (mejor a un clúster nuevo y cambiar `MONGODB_URI`). M0: `mongorestore` del artefacto `backup.gz` | variable |

Regla: los cambios de esquema son **compatibles hacia atrás** (primero añadir, luego migrar, al final quitar), para poder volver al código anterior sin tocar los datos.

## 8. Hallazgos corregidos
| # | Hallazgo | Riesgo | Corrección |
|---|---|---|---|
| 1 | Persistencia en `tareas.json`: el disco de la plataforma es efímero (se pierde al redeplegar) y las escrituras concurrentes pueden pisarse | Alto | MongoDB Atlas con repositorio dedicado |
| 2 | Sin CORS configurado | Alto | Lista blanca `CORS_ORIGINS`; origen ajeno sin cabeceras |
| 3 | En SPA, recargar `/tareas/nueva` daría 404 en hosting estático | Alto | Redirección `/* → /index.html` |
| 4 | `sw.js` podía quedar cacheado por la CDN y bloquear actualizaciones | Alto | `Cache-Control: no-cache` solo en `sw.js`; `immutable` en `/assets/*` |
| 5 | Secretos y cadena de conexión | Alto | Solo variables de entorno; `.env` ignorado; `generateValue`/`sync:false` |
| 6 | Búsqueda con regex sin escapar; ids sin validar; cuerpo sin límite; lista sin tope | Medio | Escape de regex, ObjectId validado, límite de 10 KB, máximo 200 resultados |
| 7 | Sin cabeceras de seguridad | Medio | `helmet`, HSTS, CSP y demás cabeceras en Netlify |
| 8 | Servidor aceptaba tráfico antes de tener la BD | Medio | Conecta primero; health check con ping a la BD |
| 9 | Sin límite de peticiones | Medio | 300/min por IP en producción |
| 10 | CSP bloquearía el botón con `onclick` de `offline.html` | Bajo | Enlace «Reintentar» sin JavaScript en línea |
| 11 | Sin apagado ordenado | Bajo | `SIGTERM` cierra el servidor y la conexión |

## 9. Pendientes y riesgos conocidos
- **No hay autenticación:** cualquiera que conozca la URL puede leer y escribir tareas. Es aceptable para una práctica; para uso real, añadir cuentas.
- **Límite por IP detrás de proxy:** `trust proxy` está en 1. Verifica en los logs que la IP vista no sea siempre la misma; si lo es, sube `RATE_LIMIT_PER_MIN`.
- **Plan gratuito de Render:** arranque en frío tras inactividad; no aplica a la verificación de `smoke` si la API está dormida (reintenta).
- **Cabecera CSP:** si tu API no está en `*.onrender.com`, edita `connect-src` en `netlify.toml`.
- **No ejecutado:** este paquete se escribió sin acceso a red ni a tus cuentas. Las pruebas y los umbrales deben correrse en tu máquina y en la CI.

## 10. URLs entregables (completar tras desplegar)
| Recurso | URL |
|---|---|
| Front-end | |
| API (base) | |
| Health check | |
| Repositorio | |
| Clúster Atlas | (no público) |
