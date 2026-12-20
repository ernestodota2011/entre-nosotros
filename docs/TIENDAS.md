# Publicar en tiendas de aplicaciones

Documento operativo para Google Play y App Store. Los textos legales están en `site/privacidad.html` (ES), `site/privacy.html` (EN) y `site/terminos.html`.

## Ficha común

| Campo | Valor |
|---|---|
| Nombre | Entre Nosotros |
| Nombre completo | Entre Nosotros — Amigo secreto familiar |
| Subtítulo corto | Amigo secreto familiar sin papelitos |
| Categoría | Estilo de vida / Estilo de vida y hogar (Lifestyle); alternativa: Entretenimiento |
| Idiomas | Español (predeterminado) |
| Precio | Gratis, sin compras integradas |
| Cuentas | No requiere cuenta ni registro |
| Anuncios | No |
| Analítica | No |
| Servidor | Lo elige el organizador; la app se conecta por HTTPS |
| Edad recomendada | 13+ (o la que determine el cuestionario de cada tienda) |
| Privacidad (ES) | https://ernestodota2011.github.io/entre-nosotros/privacidad.html |
| Privacidad (EN) | https://ernestodota2011.github.io/entre-nosotros/privacy.html |
| Soporte | https://github.com/ernestodota2011/entre-nosotros/issues |

### Descripción corta (80 caracteres)

> Organiza un amigo secreto familiar con enlaces privados y sorteo en segundos.

### Descripción completa (ES)

> Entre Nosotros hace que el amigo secreto de la familia sea fácil, privado y sin papelitos perdidos.
>
> Crea tu intercambio con nombre, fecha y presupuesto. Comparte un enlace de registro privado con cada persona; cada quien se une con su nombre y puede indicar su pareja u hogar para que el sorteo los tenga en cuenta. Cuando todos estén listos, realiza el sorteo con un solo toque.
>
> Cada participante recibe un enlace personal para descubrir a quién le regala. El enlace familiar permite consultar el resultado después del sorteo si alguien perdió su enlace. Tú decides si compartir por WhatsApp.
>
> Características:
> - Eventos configurables: fecha y presupuesto libre.
> - Sin cuentas ni contraseñas: enlaces privados.
> - Exclusión automática de parejas y hogares, y exclusiones manuales.
> - Sorteo verificable: nadie se regala a sí mismo ni a su pareja o conviviente.
> - Datos cifrados en el servidor.
> - Apps para Windows, macOS, Linux, Android y iOS, además de la web.
>
> Entre Nosotros no tiene anuncios ni rastreadores. El servidor lo elige quien organiza el evento; puedes usar el servidor público de demostración o alojar el tuyo.

### Descripción completa (EN)

> Entre Nosotros makes family gift exchanges simple, private and paper-free.
>
> Create an exchange with a name, date and budget. Share a private registration link; each person joins with their name and can declare a partner or household so the draw respects them. When everyone is ready, run the draw with one tap.
>
> Every participant gets a private link to discover who they are buying for. A family link lets people look up their result after the draw if they lose their personal link. Sharing via WhatsApp is one tap away.
>
> Features:
> - Configurable events: free-form date and budget.
> - No accounts or passwords: private links only.
> - Automatic partner and household exclusions, plus manual exclusions.
> - Verifiable draw: no self-gifts, no partners and no housemates.
> - Data encrypted at rest on the server.
> - Apps for Windows, macOS, Linux, Android and iOS, plus the web.
>
> Entre Nosotros has no ads and no trackers. The event organizer chooses the server; use the public demo server or self-host your own.

### Palabras clave

`amigo secreto`, `amigo invisible`, `intercambio de regalos`, `secret santa`, `navidad`, `familia`, `sorteo`, `regalos`

## Google Play (Android)

### Requisitos

- Cuenta de Google Play Console (pago único de USD 25).
- Un AAB firmado con la misma clave de subida (upload key). El APK de GitHub Releases sirve para instalación directa, pero Play exige AAB.
- Política de privacidad pública (URL de arriba) y cuestionario de seguridad de datos.

### Generar el AAB

El proyecto Android se genera con `bun run --cwd apps/desktop android:init`. Luego:

```sh
bun run --cwd apps/desktop tauri android build --aab --target aarch64
```

El archivo queda bajo `apps/desktop/src-tauri/gen/android/app/build/outputs/bundle/`. Si sale sin firmar (`*-unsigned.aab`), fírmalo con la clave de subida:

```sh
jarsigner -keystore D:\Proyectos\entre-nosotros-secrets\entre-nosotros-release.jks \
  -storepass "$ANDROID_KEYSTORE_PASSWORD" \
  -keypass "$ANDROID_KEY_PASSWORD" \
  apps/desktop/src-tauri/gen/android/app/build/outputs/bundle/universalRelease/app-universal-release-unsigned.aab \
  entre-nosotros
jarsigner -verify -verbose -certs <archivo.aab>
```

Guarda el AAB firmado como artefacto del release interno. Si vas a automatizarlo en GitHub Actions, replica el paso de firma del job `android` cambiando `apksigner` por `jarsigner`.

> **Clave de subida:** usa la misma keystore del APK. Activa **Play App Signing** cuando Play Console lo solicite: Google guarda la clave de firma de la app y tú conservas la clave de subida. Si pierdes la clave de subida puedes pedir un restablecimiento; si no usas Play App Signing y pierdes la keystore, no podrás actualizar la app.

### Pasos en Play Console

1. **Crear app:** nombre, idioma predeterminado español, aplicación gratis, declaración de políticas.
2. **App content:**
   - Política de privacidad: URL de privacidad.
   - Acceso a la app: explica que necesitas la URL de un servidor de Entre Nosotros. Para revisión, configura un servidor de demostración con HTTPS y da la URL y pasos en las notas (crear evento → compartir enlace → unirse → sortear → consultar).
   - Anuncios: no.
   - Seguridad de los datos: **no se recopilan ni comparten datos**; la app usa internet para comunicarse con el servidor que el usuario configura; no hay identificadores publicitarios ni analítica. La URL del servidor se guarda solo en el dispositivo.
   - Clasificación de contenido: cuestionario; probablemente 13+ / PEGI 3 sin violencia, apuestas ni contenido sensible.
   - Público objetivo: mayores de 13 años (evita familias con niños si no quieres requisitos adicionales de Familias).
3. **Ficha de tienda:** descripción corta y completa, icono 512×512 PNG, gráfico de funciones 1024×500, capturas de teléfono (mínimo 2, hasta 8; usa las de `site/assets/screenshots/` en 1080×1920 o capturas reales del emulador).
4. **Pruebas:** sube el AAB a **Internal testing**, añade tu correo como tester, instala desde el enlace, prueba crear evento, unirse y sortear con un servidor HTTPS real.
5. **Producción:** promueve el release, completa la revisión y envía a revisión de Google.

### Notas de revisión sugeridas

> Entre Nosotros es una app de cliente para un servidor de intercambio de regalos. El servidor de demostración es `https://<tu-demo>` (HTTPS). Al abrir, escribe esa URL y pulsa Guardar y recargar. Crea un intercambio, abre el enlace de registro en otro dispositivo o pestaña, únete con 3 nombres, realiza el sorteo y consulta el resultado personal y familiar. No hay cuentas ni pagos.

## Apple App Store (iOS y macOS)

### Requisitos

- Apple Developer Program (USD 99/año).
- Mac con Xcode para firmar; en CI solo se compila simulador sin firma.
- App Store Connect: registro de la app con bundle ID `com.aetherlogik.entrenosotros`.
- Certificados: **Apple Distribution** (iOS) y **Developer ID Application** + **Developer ID Installer** o **Apple Distribution** (macOS, según distribución).
- Perfiles de aprovisionamiento (iOS App Store) o firma automática con Xcode.
- Política de privacidad pública (ES/EN).

### iOS: construir IPA y subir a TestFlight

El proyecto iOS se genera con `bun run --cwd apps/desktop ios:init` (requiere macOS y XcodeGen). Para una build firmada de App Store:

```sh
export APPLE_CERTIFICATE="$(base64 -i certificate.p12)"
export APPLE_CERTIFICATE_PASSWORD="..."
export APPLE_SIGNING_IDENTITY="Apple Distribution: Tu Nombre (TEAMID)"
export APPLE_ID="tu@appleid.com"
export APPLE_PASSWORD="contraseña-específica-de-app"
export APPLE_TEAM_ID="TEAMID"
bun run --cwd apps/desktop tauri ios build --export-method app-store-connect --target aarch64
```

El `.ipa` queda en `apps/desktop/src-tauri/gen/apple/build/`. Súbelo con **Transporter**, Xcode Organizer o `xcrun altool`/`notarytool` según el flujo de Apple. Luego crea la versión en App Store Connect, asígnala a TestFlight y envía a revisión.

En GitHub Actions, añade los secretos `APPLE_CERTIFICATE`, `APPLE_CERTIFICATE_PASSWORD`, `APPLE_SIGNING_IDENTITY`, `APPLE_ID`, `APPLE_PASSWORD` y `APPLE_TEAM_ID`. El job de macOS ya los usa automáticamente para firmar y notarizar el DMG; el job `ios` actual solo genera el simulador sin firma, así que para un IPA firmado añade un job `ios-release` que ejecute `tauri ios build --export-method app-store-connect` con esas mismas variables de entorno.

### App Store Connect: ficha y privacidad

- **Nombre:** Entre Nosotros.
- **Subtítulo:** Amigo secreto familiar sin papelitos.
- **Categoría:** Estilo de vida; secundaria: Entretenimiento.
- **App Privacy:** “Data Not Collected”. La app no tiene analítica, publicidad ni cuentas; solo guarda en el dispositivo la URL del servidor y tus accesos.
- **Cifrado/exportación:** usa exclusivamente HTTPS/TLS estándar del sistema; responde al cuestionario de exportación en consecuencia (exento por uso estándar).
- **Acceso para revisión:** la app pide la URL del servidor al abrirse. Entrega una URL HTTPS de demostración y pasos en las notas de revisión (igual que en Google Play).
- **Capturas:** iPhone 6.9" y 6.5" (o una sola talla obligatoria según el año), iPad si declaras soporte; pueden generarse desde el simulador con la app conectada al servidor demo.
- **Edad:** 13+ (o la resultante del cuestionario).

### macOS

Para distribución directa (fuera de App Store), firma y notariza el DMG con Developer ID. El workflow actual genera un DMG universal sin firmar; consulta [FIRMA.md](FIRMA.md) para activar firma y notarización añadiendo secretos y las variables de entorno de Apple. Para Mac App Store se necesita un build firmado con Apple Distribution y un `.pkg`; puede añadirse un job específico cuando tengas la cuenta.

## Otras tiendas de escritorio (opcional)

- **Microsoft Store:** requiere empaquetar como MSIX y una cuenta de Partner Center. La vía principal actual es el instalador NSIS desde GitHub Releases. Si quieres MSIX, añade `msix` a los targets en Windows y firma con un certificado de código.
- **Linux:** publica AppImage, `.deb` y `.rpm` en GitHub Releases. Para Flathub o Snap, crea los manifiestos correspondientes y sigue sus revisiones; no son necesarios para la primera publicación.
- **macOS fuera de App Store:** DMG notarizado en GitHub Releases; es la ruta recomendada para la primera versión.

## Capturas necesarias

| Uso | Tamaño recomendado | Origen |
|---|---|---|
| Web / README | 1440×900 o 1280×800 | Navegador con servidor local |
| Google Play | 1080×1920 (mín. 2) | Emulador Android o recorte móvil |
| App Store iPhone | 1320×2868 (6.9") y 1284×2778 (6.5") | Simulador iOS |
| Icono | 1024×1024 PNG sin transparencia | `apps/desktop/src-tauri/icons/icon.png` |
| Gráfico Google Play | 1024×500 PNG | `site/assets/feature-graphic.png` |

## Cuenta de demostración para revisores

Las tiendas necesitan probar el flujo completo. Recomendaciones:

1. Despliega una instancia pública en un subdominio HTTPS con `OWNER_KEY` desactivado temporalmente o entrega una clave de organización en las notas (solo para revisión).
2. Crea un evento de ejemplo y deja los pasos exactos en las notas de revisión.
3. No incluyas enlaces privados reales de usuarios ni datos personales en capturas.
