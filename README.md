# Entre Nosotros

### Un amigo secreto, sin papelitos perdidos.

**Entre Nosotros** es una app familiar y de código abierto para organizar un intercambio de regalos: creas el evento, compartes enlaces privados y haces el sorteo respetando parejas y hogares. Sin cuentas, sin anuncios y sin instalar hojas de cálculo.

[![CI](https://github.com/ernestodota2011/entre-nosotros/actions/workflows/ci.yml/badge.svg)](https://github.com/ernestodota2011/entre-nosotros/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/ernestodota2011/entre-nosotros?color=174c35&label=release)](https://github.com/ernestodota2011/entre-nosotros/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-d7a64a.svg)](LICENSE)
[![Bun 1.5](https://img.shields.io/badge/bun-1.5.0-f9f1e1?logo=bun)](https://bun.sh/)
[![Tauri 2](https://img.shields.io/badge/Tauri-2.13-24c8db?logo=tauri)](https://v2.tauri.app/)

[![Vista previa de Entre Nosotros](site/assets/social-preview.png)](https://ernestodota2011.github.io/entre-nosotros/)

**Sitio web y descargas:** [ernestodota2011.github.io/entre-nosotros](https://ernestodota2011.github.io/entre-nosotros/) · **Descargar:** [GitHub Releases](https://github.com/ernestodota2011/entre-nosotros/releases)

## Por qué existe

Los papelitos se pierden, las parejas terminan regalándose entre sí y alguien acaba organizando todo por WhatsApp. Entre Nosotros reemplaza ese caos con un flujo simple de tres pasos: **crea el evento → comparte el enlace de registro → sortea y descubre**. Cada participante recibe un enlace privado; el organizador conserva el control y el servidor guarda los datos cifrados.

## Funciones

- **Eventos configurables:** nombre, fecha y presupuesto libres por evento (fechas entre 2000 y 2100; presupuesto de texto de hasta 60 caracteres).
- **Registro sin cuentas:** cada participante se une con su nombre desde un enlace privado. Puede declarar pareja u hogar para que el sorteo los excluya.
- **Sorteo verificable:** de 3 a 50 participantes; nadie se regala a sí mismo, ni a su pareja, ni a alguien de su mismo hogar. Si no hay solución, no guarda un resultado parcial.
- **Consulta familiar:** después del sorteo, el enlace del grupo permite buscar el nombre y confirmar la identidad antes de revelar el resultado.
- **Datos protegidos:** el estado se cifra con AES-256-GCM en SQLite; los tokens se guardan como hash. Sin analítica ni rastreadores.
- **Multiplataforma:** web adaptable y apps Tauri v2 para Windows, macOS, Linux, Android e iOS (simulador en CI; tienda pendiente de firma Apple).

## Descargar

| Plataforma | Formato | Estado |
|---|---|---|
| Windows 10/11 x64 | Instalador NSIS `.exe` | Disponible en Releases |
| macOS (Apple Silicon + Intel) | DMG universal | Disponible en Releases |
| Linux x64 | AppImage, `.deb`, `.rpm` | Disponible en Releases |
| Android 7.0+ arm64 | APK firmado | Disponible en Releases |
| iOS | Proyecto Tauri + build de simulador en CI | Compila; App Store requiere cuenta Apple Developer y firma |
| Web / autoalojado | Docker Compose o Bun | Incluido en el repositorio |

Todas las apps cliente se conectan al servidor que configures. En Android la URL debe ser HTTPS; en escritorio puedes usar `http://127.0.0.1:8787` si el servidor corre en tu equipo. El APK se firma con la clave de publicación del proyecto; Windows y macOS se publican sin firmar salvo que actives los certificados.

## Probar en local

Requisitos: [Bun](https://bun.sh/) 1.5.0 o posterior.

```sh
cp .env.example .env
# Genera una clave de 32 bytes en hexadecimal y pégala en EVENT_ENCRYPTION_KEY:
bun -e "console.log(crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''))"
bun install
bun run dev
```

Abre `http://127.0.0.1:5173`. La API queda en `http://127.0.0.1:8787` y Vite reenvía `/api` al servidor.

Con Docker (sin instalar Bun):

```sh
cp .env.example .env   # define EVENT_ENCRYPTION_KEY
docker compose up --build -d
# http://localhost:8787
```

Servidor de producción con Bun: `bun run build && bun run start`. La base queda en `./data/entre-nosotros.sqlite` salvo que definas `DB_PATH`.

## Apps de escritorio y móviles

```sh
bun run desktop:dev     # escritorio en desarrollo
bun run desktop:build   # instalador de la plataforma actual
bun run android:build   # APK arm64 (requiere Android SDK, NDK y JDK 17)
```

En macOS/iOS se necesita Xcode. Comandos de macOS universal, iOS y CI en [docs/PUBLICACION.md](docs/PUBLICACION.md) y [docs/TIENDAS.md](docs/TIENDAS.md).

## Tecnología (versiones estables actuales)

- **Servidor:** Bun 1.5.0, `bun:sqlite`, cifrado AES-256-GCM.
- **Web:** React 19.3.1, Vite 8.4.2, Tailwind CSS 4.2.1, TypeScript 7.1.2.
- **Escritorio y móvil:** Tauri 2.13.1, plugin oficial `opener` 2.7.3, Rust estable 1.95.
- **Android:** SDK Platform 37, Build Tools 37.0.0, NDK 27.3.13750724, AGP 9.5.2, Gradle 9.9.2, minSdk 24.
- **Calidad:** `bun test` (34 pruebas), typecheck y build en CI.

## Documentación

| Documento | Para qué |
|---|---|
| [docs/PUBLICACION.md](docs/PUBLICACION.md) | Desplegar el servidor, versionar, compilar todas las plataformas y publicar el release. |
| [docs/TIENDAS.md](docs/TIENDAS.md) | Fichas, textos y pasos para Google Play y App Store. |
| [docs/FIRMA.md](docs/FIRMA.md) | Claves Android, firma/notarización Apple, Windows y secretos de CI. |
| [docs/REFERENCIA.md](docs/REFERENCIA.md) | Arquitectura, variables de entorno, API y reglas del sorteo. |
| [Política de privacidad](site/privacidad.html) · [Privacy](site/privacy.html) · [Términos](site/terminos.html) | Textos legales para la landing y las tiendas. |
| [CHANGELOG.md](CHANGELOG.md) | Cambios por versión. |
| [CONTRIBUTING.md](CONTRIBUTING.md) · [SECURITY.md](SECURITY.md) · [CODE_OF_CONDUCT.md](CODE_OF_CONDUCT.md) | Cómo contribuir, reportar fallos de seguridad y convivir en la comunidad. |

## Privacidad y seguridad

- Los enlaces son capacidades privadas: quien tenga uno puede usar el acceso correspondiente. Compártelos con cuidado.
- El cifrado protege la base de datos en reposo; no es cifrado de extremo a extremo. Quien controle el servidor y la clave puede leer los datos.
- El servidor debe ir por HTTPS en producción, especialmente para Android e iOS.
- La app no pide teléfono ni correo, no envía mensajes automáticamente y no incluye rastreadores.
- Para reportar una vulnerabilidad, usa **Security → Report a vulnerability** en GitHub.

## Estado y soporte

Proyecto mantenido por [AetherLogik](https://www.aetherlogik.com). Se agradecen reportes reproducibles y mejoras acotadas; abre un issue o una discusión antes de cambios grandes. Última versión y notas: [Releases](https://github.com/ernestodota2011/entre-nosotros/releases).

## Licencia

[MIT](LICENSE) © 2026 AetherLogik. Puedes usar, modificar y distribuir el proyecto conservando el aviso de licencia.
