# Bombilla Tycoon · MVP 4 (primer salto 3D)

Esta versión mantiene la economía eléctrica + descubrimiento del miedo de los MVP anteriores y mueve la escena principal a Angular Three / Three.js.

## Qué cambia

- Habitación, suelo, paredes, techo y bombilla pasan a una escena 3D real.
- La bombilla usa una `PointLight` real y proyecta sombras.
- La cuerda sigue siendo el control 2D físico ya estabilizado. Se migrará más adelante a física 3D para no mezclar dos cambios grandes a la vez.
- La silla es ahora un objeto 3D persistente.
- El capítulo 3 cambia completamente:
  - tras 15 s de oscuridad aparece una silla con un hombre inmóvil atado;
  - lleva un saco sobre la cabeza y la cabeza queda vencida hacia un lado;
  - no hay gore: la postura y la iluminación cuentan el evento;
  - el evento NO termina por tiempo;
  - permanece en la oscuridad hasta que el jugador enciende la luz;
  - al encender, el hombre desaparece y queda únicamente la silla;
  - la silla seguirá cambiando de posición en los capítulos posteriores como antes.

## Dependencias nuevas

```bash
npm install
```

El proyecto añade:

- `angular-three@5.5.1`
- `three@0.184.0`
- `ngxtension`
- `@types/three`

Después:

```bash
npm start
```

## Para probar el evento nuevo

Si tu guardado ya había superado el antiguo capítulo 3, usa **Mejoras → Reiniciar** para volver a recorrer la historia desde el principio. El guardado anterior se mantiene deliberadamente compatible.

## Arquitectura

```text
src/app/
├── game/
│   ├── game-data.ts
│   ├── game.models.ts
│   └── game-state.service.ts
├── scene/
│   └── game-scene.component.ts   # mundo 3D
├── app.component.ts              # UI + cuerda 2D
├── app.component.html
└── app.component.scss
```

La separación es intencionada: `game/` no depende de Three.js. Más adelante podremos sustituir primitivas por modelos GLTF, añadir postprocesado o físicas Rapier sin rehacer la economía ni la progresión.

## Nota de validación

El código y la estructura se han revisado, pero en el entorno de generación no se pudo completar `npm install` porque DNS hacia `registry.npmjs.org` devuelve `EAI_AGAIN`. Por eso el build Angular final debe ejecutarse localmente después de instalar las nuevas dependencias.

## MVP 4.1 - correccion de compilacion 3D

Esta revision elimina `angular-three` y usa `three` directamente desde un componente Angular. El renderer 3D sigue aislado en `src/app/scene/game-scene.component.ts`, pero ya no depende del custom renderer ni de las ampliaciones de tipos DOM de Angular Three.

Después de sustituir los archivos ejecuta:

```bash
npm install
npm start
```

Si vienes del MVP 4 anterior, `npm install` también retirará `angular-three` y `ngxtension` del árbol de dependencias al usar el nuevo `package.json`.
