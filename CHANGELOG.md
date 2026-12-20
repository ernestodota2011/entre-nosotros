# Historial de cambios

## 0.2.0 — 2026-12-20

- App Android arm64 con configuración inicial del servidor y enlaces externos mediante el plugin oficial de Tauri.
- Configuración de publicación para Linux (AppImage, deb, rpm), macOS (DMG universal) e iOS (proyecto y build de simulador en CI).
- Pipeline de GitHub Actions que compila Windows, Linux, macOS, Android e iOS en paralelo y adjunta los instaladores a un borrador de release.
- Firma de APK Android con clave de publicación almacenada fuera del repositorio y en secretos de GitHub.
- Página de presentación (GitHub Pages), documentación de publicación, tiendas y firma.
- Dependencias actualizadas: Bun 1.5.0, TypeScript 7.1.2, `@types/bun` 1.5.0, Tauri 2.13.1, plugin opener 2.7.3.
- Onboarding móvil: en Android la app pide la URL del servidor en el primer inicio.

## 0.1.0 — 2026-12-20

- Versión inicial: servidor Bun + SQLite cifrado, web React/Vite y app de escritorio Tauri para Windows.
- Creación de eventos con fecha y presupuesto configurables, registro por invitación privada, hogares, parejas, exclusiones, sorteo verificable y consulta familiar.
- Instalador NSIS para Windows y APK Android firmado.
