# Cómo contribuir

Gracias por querer mejorar Entre Nosotros. Es un proyecto familiar y de código abierto: priorizamos cambios pequeños, claros y verificables.

## Antes de empezar

- Revisa los issues existentes o abre uno nuevo con el contexto de tu idea.
- Para cambios grandes (nuevas plataformas, cambios de modelo de datos o de seguridad), abre primero un issue para acordar el enfoque.
- No incluyas datos reales de eventos, tokens privados ni credenciales en issues, capturas o commits.

## Entorno

Requisitos: Bun 1.5.0 o posterior, Rust estable y Git.

```sh
bun install
cp .env.example .env
bun test
bun run typecheck
bun run build
```

Para desarrollo local:

```sh
bun run dev
```

Para compilar el escritorio se necesita además el toolchain de tu sistema (Visual Studio C++ en Windows, Xcode en macOS, WebKitGTK y patchelf en Linux). Las compilaciones móviles requieren Android SDK/NDK o macOS con Xcode.

## Flujo de trabajo

1. Crea una rama desde `main` con un nombre descriptivo.
2. Haz cambios acotados a un solo propósito y añade o actualiza pruebas cuando corresponda.
3. Ejecuta `bun test`, `bun run typecheck` y `bun run build` antes de abrir el PR.
4. Describe qué cambia, por qué y cómo lo probaste. Si afecta una app nativa, indica la plataforma y el comando usado.
5. Si el cambio toca cifrado, tokens, CORS, almacenamiento o publicación, explica el impacto de seguridad.

## Estilo

- Código y comentarios en español o inglés consistente con el archivo que editas; el texto visible al usuario va en español.
- No añadas dependencias grandes sin discutirlo antes.
- Respeta la privacidad por defecto: sin rastreadores, sin analytics de terceros y sin cuentas obligatorias.
- Los commits deben ser legibles y sin atribución a herramientas de IA.

## Licencia

Al contribuir aceptas que tu aportación se publique bajo la licencia MIT de este repositorio.
