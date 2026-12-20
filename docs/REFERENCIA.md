# Referencia técnica

## Arquitectura

```mermaid
flowchart LR
  U["Navegador móvil o escritorio"] --> W["Web React + Vite"]
  D["Apps Tauri: Windows, macOS, Linux"] --> W
  M["Apps Tauri: Android, iOS"] --> W
  W -->|API JSON + token Bearer| S["Servidor Bun"]
  S --> C["@entre-nosotros/core<br/>dominio, cifrado, sorteo"]
  S --> DB[("SQLite cifrado")]
  S --> ST["Web estática compilada"]
```

| Ruta | Contenido |
|---|---|
| `packages/core` | Dominio, validaciones, sorteo, cifrado, tokens y accesos de dispositivo. |
| `apps/server` | API HTTP, CORS, SQLite, servicio y servidor de archivos estáticos. |
| `apps/web` | Interfaz React 19, Vite 8 y Tailwind CSS 4. |
| `apps/desktop` | App Tauri v2 para escritorio y móvil; `src-tauri/` incluye configuración Rust, iconos y configuraciones por plataforma. |
| `site/` | Landing pública y políticas legales para GitHub Pages. |
| `docs/` | Publicación, tiendas, firma y referencia. |
| `scripts/dev.ts` | Arranque simultáneo de API y web en desarrollo. |

## Configuración del servidor

| Variable | Default | Descripción |
|---|---|---|
| `EVENT_ENCRYPTION_KEY` | — | Obligatoria. 64 caracteres hexadecimales (32 bytes). Si falta o es inválida, el servidor no arranca. |
| `OWNER_KEY` | vacío | Si se define, `POST /api/events` exige `X-Owner-Key` con este valor. |
| `HOST` | `127.0.0.1` | Interfaz de escucha. En Docker se usa `0.0.0.0`. |
| `PORT` | `8787` | Puerto HTTP. |
| `DB_PATH` | `./data/entre-nosotros.sqlite` | Archivo SQLite. |
| `WEB_DIST` | `apps/web/dist` | Directorio de la web compilada. |
| `ALLOWED_ORIGINS` | vacío | Orígenes extra separados por coma. Ya se permiten el mismo origen, Vite local y los orígenes de Tauri (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`). |

No publiques `.env` ni reutilices claves de producción en desarrollo. Si pierdes `EVENT_ENCRYPTION_KEY`, los eventos existentes no se pueden descifrar.

## API

Todas las respuestas son JSON salvo los archivos estáticos. Las rutas privadas reciben el token en `Authorization: Bearer <token>`.

| Método | Ruta | Uso |
|---|---|---|
| `GET` | `/api/health` | Comprobación de vida. |
| `GET` | `/api/config` | Indica si el servidor exige `OWNER_KEY`. |
| `POST` | `/api/events` | Crea un evento. El cliente genera `id`, `adminToken` e `inviteToken`; este último es `SHA-256("invite:" + adminToken)`. |
| `GET` | `/api/events/:id?view=admin` | Vista de organización. |
| `GET` | `/api/events/:id?view=join` | Vista de registro con el token de invitación. |
| `GET` | `/api/events/:id?view=me` | Resultado personal con el enlace privado. |
| `GET` | `/api/events/:id?view=family` | Estado del evento con el enlace familiar. |
| `POST` | `/api/events/:id` | Acciones `join`, `participant`, `partner`, `household`, `exclusion`, `remove`, `draw`, `delete`. |
| `POST` | `/api/events/:id?view=family` | Acciones `find` y `reveal` del enlace familiar. |

Las reglas de validación, tamaños máximos y el algoritmo de sorteo viven en `packages/core` y se comparten entre servidor y web.

## Reglas de producto

- Entre 3 y 50 participantes.
- Nadie se regala a sí mismo, ni a su pareja, ni a alguien de su mismo hogar.
- Si no existe una solución válida, el sorteo no guarda un resultado parcial.
- Fecha y presupuesto se configuran por evento. `DEFAULT_EVENT_DATE = "2026-12-24"` y `DEFAULT_EVENT_BUDGET = "$25"` son solo valores iniciales de la interfaz.
- `date` acepta fechas reales `YYYY-MM-DD` entre 2000 y 2100; `budget` es texto libre de 1 a 60 caracteres.
- Tamaños máximos: nombre de evento 80, nombre de participante 60, presupuesto 60, hogar 40.

## Seguridad y privacidad

- Los enlaces de administración, invitación, resultado personal y grupo familiar son capacidades privadas: quien tenga uno puede usar el acceso correspondiente.
- El estado del evento se cifra con AES-256-GCM antes de guardarse en SQLite. Los tokens de acceso se guardan como hash.
- La app no pide teléfono ni correo y no envía mensajes automáticos. El botón de WhatsApp solo abre un mensaje que tú decides enviar.
- El cifrado protege una copia de la base de datos; no es cifrado de extremo a extremo. Quien controle el servidor y la clave puede leer los datos.
- Las apps móviles release requieren HTTPS; Android bloquea tráfico HTTP en claro e iOS aplica App Transport Security.
- No hay cuentas ni recuperación de enlaces personales por parte del organizador. Cada participante debe guardar su enlace.

## Limitaciones conocidas

- Las apps son clientes de un servidor accesible; no funcionan sin conexión.
- La base de datos es un archivo SQLite local o un volumen Docker; no está pensada para escalar horizontalmente sin reemplazar el almacenamiento.
- Cualquier persona con el enlace del grupo familiar puede consultar otro nombre tras confirmarlo; compártelo solo con el grupo.
- El instalador de Windows, el DMG de macOS y el APK de Android no están firmados con certificados comerciales salvo que configures los secretos descritos en [FIRMA.md](FIRMA.md).

## Pruebas

```sh
bun test
bun run typecheck
bun run build
```

La suite cubre dominio, cifrado, accesos de dispositivo, familia, servicio, HTTP y servidor estático. El flujo completo de creación, registro, hogares, sorteo y consulta familiar se puede probar manualmente con `bun run dev`.
