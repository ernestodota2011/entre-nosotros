# Firma, claves y secretos

Estado actual del proyecto:

- **Android:** keystore de publicación creada y respaldada fuera del repositorio; secretos cargados en GitHub Actions. El pipeline firma el APK en cada release.
- **macOS:** build universal sin firmar. La firma/notarización se activa añadiendo secretos de Apple.
- **iOS:** build de simulador sin firma en CI. Requiere cuenta de Apple Developer para IPA, TestFlight y App Store.
- **Windows:** instalador sin firmar. Se recomienda certificado Authenticode para evitar advertencias de SmartScreen.
- **Linux:** artefactos sin firma GPG; puedes firmar manualmente si publicas repositorios propios.

## Android

### Material actual (no está en el repositorio)

- Keystore: `D:\Proyectos\entre-nosotros-secrets\entre-nosotros-release.jks`
- Credenciales: `D:\Proyectos\entre-nosotros-secrets\credentials.txt`
- Alias: `entre-nosotros`
- SHA-256 del certificado: `f5ad7ae0ce6123cc21c8fcdd40593549293868df610e72b5957759bf0571ca77`

Haz al menos dos copias de seguridad en ubicaciones seguras. Si pierdes la keystore y no usas Play App Signing, no podrás publicar actualizaciones de la app con el mismo identificador. Si usas Play App Signing, puedes solicitar a Google un restablecimiento de la clave de subida.

### Secretos en GitHub

Configurados en `ernestodota2011/entre-nosotros` (Settings → Secrets and variables → Actions):

| Secreto | Contenido |
|---|---|
| `ANDROID_KEYSTORE_BASE64` | Keystore `.jks` codificada en base64 |
| `ANDROID_KEYSTORE_PASSWORD` | Contraseña del almacén |
| `ANDROID_KEY_ALIAS` | `entre-nosotros` |
| `ANDROID_KEY_PASSWORD` | Contraseña de la clave |

Para verificar que están cargados: `gh secret list --repo ernestodota2011/entre-nosotros`.

### Firmar un APK manualmente

```powershell
$env:JAVA_HOME = "C:\Ruta\a\jdk-17"
$env:Path = "$env:JAVA_HOME\bin;$env:Path"
$cred = @{}
Get-Content "D:\Proyectos\entre-nosotros-secrets\credentials.txt" | ForEach-Object {
  if ($_ -match '^([^=]+)=(.*)$') { $cred[$matches[1]] = $matches[2] }
}
& "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" sign `
  --ks $cred.storeFile `
  --ks-key-alias $cred.keyAlias `
  --ks-pass "pass:$($cred.storePassword)" `
  --key-pass "pass:$($cred.keyPassword)" `
  --out "Entre.Nosotros_0.2.0_arm64.apk" `
  "apps\desktop\src-tauri\gen\android\app\build\outputs\apk\universal\release\app-universal-release-unsigned.apk"
& "$env:ANDROID_HOME\build-tools\37.0.0\apksigner.bat" verify --verbose --print-certs "Entre.Nosotros_0.2.0_arm64.apk"
```

### Generar una keystore nueva (solo si empiezas un proyecto nuevo)

```sh
keytool -genkeypair -v \
  -keystore entre-nosotros-release.jks \
  -alias entre-nosotros \
  -keyalg RSA -keysize 4096 -validity 10000 \
  -storepass "<contraseña>" -keypass "<contraseña>" \
  -dname "CN=AetherLogik, OU=Entre Nosotros, O=AetherLogik, L=Miami, ST=Florida, C=US"
base64 -w 0 entre-nosotros-release.jks > keystore.b64
gh secret set ANDROID_KEYSTORE_BASE64 < keystore.b64
```

En macOS usa `base64 -i entre-nosotros-release.jks` o `base64 < archivo`.

## Apple: macOS

Variables que reconoce Tauri para firmar y notarizar el DMG:

| Variable | Uso |
|---|---|
| `APPLE_CERTIFICATE` | Certificado `.p12` (Developer ID Application) en base64 |
| `APPLE_CERTIFICATE_PASSWORD` | Contraseña del `.p12` |
| `APPLE_SIGNING_IDENTITY` | Nombre exacto de la identidad, p. ej. `Developer ID Application: AetherLogik (TEAMID)` |
| `APPLE_ID` | Apple ID para notarización |
| `APPLE_PASSWORD` | Contraseña específica de app para notarización |
| `APPLE_TEAM_ID` | Team ID de 10 caracteres |

Añádelos como secretos en GitHub. El job `desktop (macos)` de `.github/workflows/release.yml` ya los detecta: si `APPLE_CERTIFICATE` está presente, los exporta al entorno del build; Tauri importa el certificado en un llavero temporal y notariza el DMG automáticamente. Sin ellos, el DMG se genera sin firma y Gatekeeper muestra una advertencia.

Comprobación local del DMG firmado:

```sh
codesign --verify --deep --strict --verbose=2 "Entre Nosotros.app"
spctl -a -vvv -t install "Entre Nosotros.dmg"
xcrun stapler validate "Entre Nosotros.dmg"
```

## Apple: iOS

Requisitos:

1. Cuenta de Apple Developer Program activa.
2. App Store Connect → Apps → nueva app con bundle ID `com.aetherlogik.entrenosotros`.
3. Certificado **Apple Distribution** y perfil de aprovisionamiento de App Store (o firma automática en Xcode con tu Team).
4. Contraseña específica de app de Apple ID para automatización (`APPLE_PASSWORD`).

Variables para `tauri ios build --export-method app-store-connect`:

```sh
export APPLE_CERTIFICATE="<p12 en base64>"
export APPLE_CERTIFICATE_PASSWORD="<contraseña>"
export APPLE_SIGNING_IDENTITY="Apple Distribution: Tu Nombre (TEAMID)"
export APPLE_ID="tu@appleid.com"
export APPLE_PASSWORD="<contraseña específica de app>"
export APPLE_TEAM_ID="TEAMID"
bun run --cwd apps/desktop tauri ios build --export-method app-store-connect --target aarch64
```

Alternativa para desarrollo sin cuenta de pago: Xcode con un Apple ID gratuito permite instalar en tu propio dispositivo durante 7 días; no sirve para TestFlight ni App Store. Para distribución a terceros con sideloading se requiere firmar con un certificado (AltStore, Sideloadly, etc.).

El job `ios` del workflow actual compila el simulador sin firma para validar que el proyecto compila. No sube nada a App Store ni adjunta el artefacto al release.

## Windows (opcional)

Para firmar el instalador NSIS necesitas un certificado Authenticode (EV o estándar) y configurar en `tauri.conf.json` (o `tauri.windows.conf.json`):

```json
{
  "bundle": {
    "windows": {
      "certificateThumbprint": "HUELLA_SHA1",
      "digestAlgorithm": "sha256",
      "timestampUrl": "http://timestamp.digicert.com",
      "signCommand": "..."
    }
  }
}
```

En CI se importa el certificado en el almacén de Windows y se configura `certificateThumbprint`. Mientras no lo hagas, SmartScreen advertirá que el editor es desconocido. Es opcional para publicar en GitHub Releases, pero recomendable para distribución masiva.

## Linux (opcional)

- Los paquetes `.deb` y `.rpm` pueden firmarse con GPG si publicas un repositorio propio.
- AppImage admite firma incrustada (`--sign` con `appimagetool`).
- El job `publish` del workflow genera `SHA256SUMS.txt` con todos los binarios del release; verifica con `sha256sum -c SHA256SUMS.txt`. Si publicas a mano, genéralos con `sha256sum *`.

## Buenas prácticas

- Nunca subas keystores, `.p12`, `.env`, contraseñas ni tokens al repositorio.
- Rota cualquier secreto que aparezca en logs o capturas.
- Limita quién puede leer los secretos de Actions; usa environments con aprobación para releases de producción si el repositorio crece.
- Guarda copia de las claves fuera del equipo de desarrollo y documenta quién tiene acceso.
