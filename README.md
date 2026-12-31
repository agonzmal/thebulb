# Angular Bombilla — Horror Tycoon MVP 1

Primer MVP jugable del concepto **horror tycoon** construido sobre la demo de la bombilla y la cuerda física.

## Requisitos

- Node.js 24.15+ (probado conceptualmente para tu Node 24.23.0)
- npm 11+
- Angular 22.3.2+

> Incluyo un `.npmrc` local apuntando a `https://registry.npmjs.org/` para que este proyecto no herede el Artifactory corporativo que te bloqueó antes.

## Arranque

```bash
npm install
npm start
```

Abre `http://localhost:4200`.

## Qué incluye este MVP

### Bucle principal

- La partida empieza con la luz encendida.
- Tirar de la cuerda apaga/enciende la bombilla.
- Al apagar recibes una pequeña recompensa inicial.
- Mientras permanezca apagada generas **Miedo (◉)** por segundo.
- El multiplicador de oscuridad crece al superar 8, 18, 30 y 45 segundos.
- Encender la luz reinicia el tiempo de la sesión oscura.

### Historia paranormal: El Observador

La historia tiene cinco capítulos progresivos:

1. Algo te observa.
2. Está más cerca.
3. No estaba solo.
4. La niña.
5. La mano.

Solo puede avanzarse un capítulo por cada sesión de oscuridad. Si enciendes la luz mientras el evento está reproduciéndose, ese intento se cancela y tendrás que volver a provocarlo.

Los capítulos descubiertos se guardan en el **Archivo paranormal**.

### Mejoras

- **Filamento inestable**: aumenta la producción base.
- **Cortinas opacas**: aumenta el multiplicador de oscuridad.
- **Espejo agrietado**: aumenta la recompensa de los eventos.
- **Temporizador eléctrico**: desbloquea automatización encendido/apagado y puede pausarse.

### Persistencia

La partida se guarda automáticamente en `localStorage` cada pocos segundos y en acciones relevantes.

Clave utilizada:

```text
angular-bombilla-mvp1
```

Desde el Archivo paranormal puedes reiniciar la partida.

## Arquitectura inicial

```text
src/app/
├── app.component.ts       # escena + física de cuerda + interacción
├── app.component.html     # habitación, HUD, eventos y paneles
├── app.component.scss     # escena, animaciones y UI
└── game/
    ├── game.models.ts
    ├── game-data.ts       # historia y catálogo de mejoras
    └── game-state.service.ts # economía, eventos, progreso y guardado
```

La lógica del juego ya está separada de la representación. Esto es intencionado para que en la siguiente fase podamos sustituir la habitación HTML/SCSS por una escena Angular Three sin reescribir economía, progresión, guardado ni eventos.

## Angular Three

Este MVP **todavía no usa Three.js**. Primero valida el bucle de juego y el ritmo de los eventos con la escena actual.

El proyecto ya se deja en Angular 22.3.2+, compatible con Angular Three 5. Cuando pasemos la habitación a 3D, la instalación recomendada por Angular Three será la del plugin/core correspondiente a la rama 5 y mantendremos el estado del juego separado de la escena.

## Siguiente fase propuesta

1. Instalar Angular Three 5.
2. Crear habitación 3D con cámara fija.
3. Bombilla como fuente de luz real.
4. Reproducir los cinco eventos actuales en la escena 3D.
5. Mantener temporalmente la cuerda 2D o migrarla después a físicas 3D.
6. Añadir ambientación sonora y más eventos ambientales no narrativos.
