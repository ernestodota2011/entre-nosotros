# Publicar Entre Nosotros

Esta guía cubre todo lo necesario para poner Entre Nosotros en producción: servidor, apps de escritorio y móviles, releases en GitHub y páginas públicas. Para la ficha de tiendas consulta [TIENDAS.md](TIENDAS.md); para claves y firma, [FIRMA.md](FIRMA.md).

## 1. Qué se publica

Entre Nosotros tiene dos piezas independientes:

```mermaid
flowchart LR
  S["Servidor Bun + SQLite cifrado<br/>HTTPS público"] --> W["Web responsive"]
  S --> D["Apps de escritorio<br/>Windows · macOS · Linux"]
  S --> M["Apps móviles<br/>Android · iOS"]
  R["GitHub Releases"] --> D
  R --> M
  P["GitHub Pages"] --> L["Landing + privacidad"]
```

- **Servidor:** guarda los eventos, la API y la web. Debe ser accesible por los clientes.
- **Clientes nativos:** son envoltorios Tauri del mismo frontend; no guardan datos del evento. Al abrirlos se conectan a la URL de servidor configurada.
- **GitHub Releases:** distribuye instaladores y APK.
- **GitHub Pages:** publica la landing y las políticas legales que piden las tiendas.

## 2. Desplegar el servidor

Requisitos: un dominio o subdominio, HTTPS y un host con Docker (o Bun 1.5+). Ejemplo de dominio: `https://eventos.tudominio.com`.

```sh
cp .env.example .env
# Genera una clave de 32 bytes en hexadecimal:
bun -e "console.log(crypto.randomUUID().replaceAll('-', '') + crypto.randomUUID().replaceAll('-', ''))"
# Pega el resultado en EVENT_ENCRYPTION_KEY dentro de .env
docker compose up --build -d
```

En producción:

- Define `OWNER_KEY` si el servidor será público y solo tú crearás eventos.
- Coloca un proxy inverso con TLS (Caddy, Nginx o Traefik) delante del puerto `8787`. Ejemplo mínimo con Caddy:

  ```caddyfile
  eventos.tudominio.com {
      reverse_proxy 127.0.0.1:8787
  }
  ```

- **HTTPS es obligatorio para Android e iOS en compilaciones release.** Android bloquea tráfico HTTP en claro y iOS aplica App Transport Security. Solo las compilaciones debug de Android permiten HTTP local.
- `ALLOWED_ORIGINS` normalmente no necesita cambios: ya se permiten el mismo origen, Vite local y los orígenes de Tauri (`tauri://localhost`, `http://tauri.localhost`, `https://tauri.localhost`). Añade orígenes extra separados por coma solo si usas otro frontend.
- Respalda el volumen `entre-nosotros-data` y `.env`. Sin `EVENT_ENCRYPTION_KEY` los eventos existentes no se pueden descifrar.
- Verifica salud y CORS:

  ```sh
  curl https://eventos.tudominio.com/api/health
  ```

- Prueba un evento completo desde la web pública antes de publicar apps.

## 3. Versionar y etiquetar

Antes de un release, actualiza la versión en:

- `package.json` (raíz)
- `apps/*/package.json` y `packages/core/package.json`
- `apps/desktop/src-tauri/tauri.conf.json` (`version`)
- `apps/desktop/src-tauri/Cargo.toml` (`version`)
- `CHANGELOG.md`

Después:

```sh
bun install
bun test
bun run typecheck
bun run build
git add -A
git commit -m "Release v0.2.0"
git tag -a v0.2.0 -m "Entre Nosotros v0.2.0"
git push origin main --tags
```

El push de la etiqueta `v*` dispara `.github/workflows/release.yml`.

## 4. Qué compila el pipeline

| Job | Runner | Resultado |
|---|---|---|
| `desktop (windows)` | `windows-latest` | Instalador NSIS `.exe` |
| `desktop (linux)` | `ubuntu-22.04` | `.AppImage`, `.deb`, `.rpm` |
| `desktop (macos)` | `macos-latest` | `.dmg` universal (Apple Silicon + Intel) |
| `android` | `ubuntu-latest` | APK arm64 firmado |
| `ios` | `macos-latest` | `.xcarchive` de simulador sin firma (artefacto de CI) |
| `publish` | `ubuntu-latest` | Borrador de release con todos los instaladores públicos |

Todos los jobs corren en paralelo y no comparten archivos entre sí. El job `publish` solo se ejecuta al empujar una etiqueta `v*`; con `workflow_dispatch` se compilan y suben artefactos de Actions sin tocar Releases.

Notas por plataforma:

- **Windows:** el instalador no está firmado salvo que configures un certificado Authenticode. SmartScreen mostrará una advertencia.
- **macOS:** el DMG se genera sin firmar si no hay secretos de Apple; Gatekeeper mostrará “no se puede verificar el desarrollador”. Para distribución seria, firma y notariza (ver [FIRMA.md](FIRMA.md)). Un mismo DMG sirve para Intel y Apple Silicon.
- **Linux:** el AppImage es portable; `.deb` cubre Debian/Ubuntu; `.rpm` cubre Fedora/RHEL. Se compilan en Ubuntu 22.04 para mantener compatibilidad de glibc.
- **Android:** el APK se firma con la clave de publicación del proyecto. Es arm64 y requiere Android 7.0 o superior. Usa HTTPS en el servidor.
- **iOS:** el job de CI valida el proyecto y genera un `.xcarchive` de simulador sin firma. No es instalable en iPhone ni publicable en App Store; para eso necesitas una cuenta de Apple Developer y firma (ver [TIENDAS.md](TIENDAS.md)).

## 5. Revisar y publicar el release

1. Abre GitHub → **Releases** y localiza el borrador `Entre Nosotros vX.Y.Z`.
2. Descarga cada artefacto y pruébalo en su plataforma:
   - Windows: instala y abre; configura el servidor en el botón **Servidor**.
   - Linux: `chmod +x` al AppImage; prueba también el `.deb`.
   - macOS: abre el DMG; si no está firmado, clic derecho → Abrir.
   - Android: instala el APK y configura la URL HTTPS en el primer inicio.
3. Comprueba que la versión mostrada y el tamaño de los archivos sean correctos. El job `publish` genera automáticamente `SHA256SUMS.txt`; puedes verificar un archivo con `sha256sum -c SHA256SUMS.txt`.
4. Pulsa **Publish release**. El borrador es privado hasta este paso.

Para builds manuales sin release:

```sh
bun run android:build        # APK sin firmar en gen/android/.../outputs/apk
bun run desktop:build        # instalador de la plataforma actual
```

En macOS, para generar DMG universal: `bun run --cwd apps/desktop tauri build --target universal-apple-darwin --bundles dmg`. En Linux: `--bundles appimage,deb,rpm`.

## 6. Página pública y metadatos del repositorio

El workflow `.github/workflows/pages.yml` publica `site/` en GitHub Pages en cada push a `main` que toque la landing. Actívalo una vez en **Settings → Pages → Build and deployment → GitHub Actions**.

URLs resultantes (asumiendo el repo `ernestodota2011/entre-nosotros`):

- Landing: `https://ernestodota2011.github.io/entre-nosotros/`
- Privacidad ES: `https://ernestodota2011.github.io/entre-nosotros/privacidad.html`
- Privacy EN: `https://ernestodota2011.github.io/entre-nosotros/privacy.html`
- Términos: `https://ernestodota2011.github.io/entre-nosotros/terminos.html`

Tareas manuales en GitHub:

1. **About:** descripción corta, sitio web (landing), topics (`amigo-secreto`, `secret-santa`, `family`, `react`, `vite`, `bun`, `tauri`, `self-hosted`, `privacy`).
2. **Social preview:** sube `site/assets/social-preview.png` (1280×640) en Settings → General.
3. **Discussions** e **Issues:** actívalos si quieres canal público de soporte.

## 7. Publicación en tiendas

- Google Play, App Store y opciones de tienda de escritorio: [TIENDAS.md](TIENDAS.md).
- Firma Android, Apple, Windows y Linux: [FIRMA.md](FIRMA.md).
- Textos legales: `site/privacidad.html`, `site/privacy.html`, `site/terminos.html`.

## 8. Checklist antes de anunciar

- [ ] Servidor en HTTPS con `EVENT_ENCRYPTION_KEY` propia y respaldo probado.
- [ ] `bun test`, `bun run typecheck` y `bun run build` en verde en `main`.
- [ ] Release `vX.Y.Z` revisado y publicado con todos los artefactos.
- [ ] Windows, Linux, macOS y Android probados contra el servidor público.
- [ ] Landing y páginas de privacidad accesibles por HTTPS.
- [ ] About del repositorio actualizado y social preview subido.
- [ ] Firma de código configurada o advertencia documentada para los usuarios.
- [ ] Secretos de firma respaldados fuera del repositorio.

## 9. Problemas frecuentes

- **Android no conecta:** confirma que la URL usa `https://`; una IP HTTP solo funciona en build debug.
- **macOS bloquea la app:** es esperable sin firma/notarización; clic derecho → Abrir o firma el DMG.
- **El APK no instala:** debe estar firmado; usa el artefacto de Release, no el `-unsigned.apk` local.
- **Los enlaces privados no abren desde el móvil:** deben apuntar a la URL pública del servidor, no a `127.0.0.1`.
- **Error de CORS:** revisa que el servidor tenga HTTPS correcto y que el origen esté permitido; en desarrollo local usa los orígenes ya incluidos.
