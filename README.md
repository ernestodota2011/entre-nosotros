# Entre Nosotros

Aplicación familiar para organizar un intercambio de regalos, compartir invitaciones privadas y hacer el sorteo sin papelitos. Incluye servidor HTTP con API, interfaz web adaptable a móvil y aplicación de escritorio para Windows con Tauri.

## Qué incluye

- **Eventos configurables:** nombre, fecha y presupuesto se definen al crear cada intercambio. Los valores iniciales de la interfaz (`2026-12-24` y `$25`) son solo sugerencias; acepta fechas reales entre 2000 y 2100 y presupuestos de texto libre de hasta 60 caracteres.
- **Registro sin cuentas:** cada participante recibe un enlace privado. Al unirse puede declarar que su pareja también participa; los nombres se normalizan para evitar duplicados.
- **Administración:** hogares, parejas pendientes, exclusiones manuales, sorteo y borrado del evento.
- **Sorteo verificable:** entre 3 y 50 participantes; nadie se regala a sí mismo, ni a su pareja, ni a alguien de su mismo hogar. Si no existe una solución, no guarda un resultado parcial.
- **Consulta familiar:** después del sorteo, el enlace del grupo permite buscar el nombre y confirmar la identidad antes de revelar el resultado.
- **Datos protegidos:** el estado del evento se cifra con AES-256-GCM antes de guardarse en SQLite. Los tokens de acceso nunca se almacenan en claro.
- **Escritorio:** cliente Tauri v2 para Windows que se conecta al servidor configurado desde la propia aplicación.

## Arquitectura

```mermaid
flowchart LR
  U["Navegador móvil o escritorio"] --> W["Web React + Vite"]
  D["App Tauri Windows"] --> W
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
| `apps/desktop` | Configuración Rust/Tauri v2 e iconos para Windows. |
| `scripts/dev.ts` | Arranque simultáneo de API y web en desarrollo. |

## Requisitos

- [Bun](https://bun.sh/) 1.3.13 o posterior.
- Para compilar el escritorio: Rust estable, herramientas de compilación de Visual Studio con C++ y WebView2 (incluido en Windows 10/11 actualizado).
- Opcional: Docker y Docker Compose para desplegar el servidor.

## Inicio rápido

```sh
bun install
cp .env.example .env
```

Genera una clave de cifrado de 32 bytes (64 caracteres hexadecimales) y escríbela en `EVENT_ENCRYPTION_KEY` dentro de `.env`:

```sh
bun -e "console.log(crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''))"
```

Levanta API y web en desarrollo:

```sh
bun run dev
```

- Web: `http://127.0.0.1:5173`
- API: `http://127.0.0.1:8787`

Vite reenvía `/api` al servidor. Los enlaces privados se generan con el origen de la web (`5173` en desarrollo).

### Ejecución local de producción

```sh
bun run build
bun run start
```

El servidor sirve la web compilada y la API en `http://127.0.0.1:8787`. La base de datos queda en `./data/entre-nosotros.sqlite` salvo que definas `DB_PATH`.

## Aplicación de escritorio

La app de escritorio es un cliente del servidor: no incluye una copia local de la base de datos. Al abrirla por primera vez apunta a `http://127.0.0.1:8787`; desde el botón **Servidor** del encabezado puedes cambiarlo por una URL HTTPS pública o local. La dirección se guarda en el almacenamiento de la app y se comprueba con `/api/health` antes de aplicarla.

Desarrollo con recarga:

```sh
# Terminal 1: servidor local
bun run dev:server

# Terminal 2: Tauri inicia Vite y abre la ventana
bun run desktop:dev
```

Compilar el instalador de Windows:

```sh
bun run desktop:build
```

Resultados:

- Ejecutable directo: `apps/desktop/src-tauri/target/release/entre-nosotros.exe`
- Instalador NSIS: `apps/desktop/src-tauri/target/release/bundle/nsis/Entre Nosotros_0.1.0_x64-setup.exe`

El flujo de GitHub Actions `.github/workflows/release.yml` compila y adjunta el instalador a un borrador de release cuando empujas una etiqueta `v*`.

## Docker

```sh
cp .env.example .env
# Define EVENT_ENCRYPTION_KEY en .env
docker compose up --build -d
```

La aplicación queda en `http://localhost:8787` y la base de datos en el volumen `entre-nosotros-data`. Para producción, publícala detrás de un proxy inverso con HTTPS; el servidor confía en el encabezado de origen solo para los orígenes permitidos y los enlaces privados deben circular por HTTPS.

## Configuración

| Variable | Default | Descripción |
|---|---|---|
| `EVENT_ENCRYPTION_KEY` | — | Obligatoria. 64 caracteres hexadecimales (32 bytes). Si falta o es inválida, el servidor no arranca. |
| `OWNER_KEY` | vacío | Si se define, `POST /api/events` exige `X-Owner-Key` con este valor. |
| `HOST` | `127.0.0.1` | Interfaz de escucha. En Docker se usa `0.0.0.0`. |
| `PORT` | `8787` | Puerto HTTP. |
| `DB_PATH` | `./data/entre-nosotros.sqlite` | Archivo SQLite. |
| `WEB_DIST` | `apps/web/dist` | Directorio de la web compilada. |
| `ALLOWED_ORIGINS` | vacío | Orígenes extra separados por coma. Ya se permiten el mismo origen, Vite local y los orígenes de Tauri. |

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

## Pruebas y verificación

```sh
bun test
bun run typecheck
bun run build
```

La suite cubre dominio, cifrado, accesos de dispositivo, familia, servicio, HTTP y servidor estático. El flujo completo de creación, registro, hogares, sorteo y consulta familiar se puede probar manualmente con `bun run dev`.

## Seguridad y privacidad

- Los enlaces de administración, invitación, resultado personal y grupo familiar son capacidades privadas: quien tenga uno puede usar el acceso correspondiente.
- La app no pide teléfono ni correo y no envía mensajes automáticos. El botón de WhatsApp solo abre un mensaje que tú decides enviar.
- El cifrado protege una copia de la base de datos; no es cifrado de extremo a extremo. Quien controle el servidor y la clave puede leer los datos.
- Los hogares y las parejas se excluyen automáticamente en el sorteo; las exclusiones manuales se administran antes de sortear.
- Un sorteo realizado es definitivo. El borrado elimina el evento y sus asignaciones.

## Limitaciones conocidas

- La app de escritorio requiere un servidor accesible; no funciona sin conexión.
- No hay cuentas con contraseña ni recuperación de enlaces personales por parte del organizador. Cada participante debe guardar su enlace.
- Cualquier persona con el enlace del grupo familiar puede consultar otro nombre tras confirmarlo; compártelo solo con el grupo.
- La base de datos es un archivo SQLite local o un volumen Docker; no está pensada para escalar horizontalmente sin reemplazar el almacenamiento.
