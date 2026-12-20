# Política de seguridad

Entre Nosotros maneja enlaces privados que dan acceso a la administración de un evento, a la inscripción, al resultado personal y a la consulta familiar. Trata esos enlaces como contraseñas.

## Reportar una vulnerabilidad

No abras un issue público con detalles explotables. Usa **Security → Report a vulnerability** en este repositorio (GitHub Security Advisories) o contacta a AetherLogik por [www.aetherlogik.com](https://www.aetherlogik.com). Incluye:

- versión afectada (web, servidor, escritorio o móvil);
- pasos para reproducir;
- impacto que estimas;
- si es posible, una prueba de concepto mínima sin datos reales de terceros.

Agradecemos que des tiempo razonable para corregir antes de divulgar públicamente.

## Alcance

Este repositorio incluye el servidor, la web y las apps cliente. No incluye bases de datos ni infraestructura de terceros. Quedan fuera del alcance los ataques de denegación de servicio, la ingeniería social y los problemas derivados de un servidor mal configurado (por ejemplo, servir la aplicación sin HTTPS en producción).

## Prácticas recomendadas para operadores

- Sirve la aplicación siempre por HTTPS, especialmente en Android e iOS.
- Define una `EVENT_ENCRYPTION_KEY` aleatoria de 32 bytes (64 caracteres hexadecimales) y guárdala como secreto.
- No publiques `.env`, claves de cifrado, keystores ni enlaces privados.
- Usa `OWNER_KEY` si el servidor será accesible públicamente y solo tú crearás eventos.
- Mantén las dependencias actualizadas y aplica los avisos de seguridad de Bun, Tauri y Rust.
- Versiona las copias de seguridad de SQLite y prueba la restauración.

## Versiones soportadas

Se aplican correcciones de seguridad a la última versión publicada en `main`. Las versiones anteriores pueden no recibir parches.
