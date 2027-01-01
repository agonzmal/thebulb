# Bombilla Tycoon - MVP 2

Segundo MVP del proyecto. La progresión cambia para que el jugador empiece creyendo que está ante un pequeño tycoon eléctrico y descubra más adelante la economía del miedo.

## Requisitos

- Node 24.15+ (el proyecto del usuario usa Node 24.23.0)
- npm 11+
- Angular 22.3.2+

El `.npmrc` local usa el registro público de npm para no heredar el Artifactory corporativo.

## Ejecutar

```bash
npm install
npm start
```

Si ya habías instalado las dependencias del MVP anterior, tras sustituir `src` y `tsconfig.json` normalmente basta con:

```bash
npm start
```

## Bucle inicial

Al comenzar solo existen:

- habitación vacía;
- bombilla;
- cuerda física;
- electricidad (⚡).

La electricidad se obtiene al pasar la bombilla de apagada a encendida. El apagado no entrega recompensa.

### Mejoras eléctricas

- **Bobina de inducción**: aumenta la electricidad de cada encendido.
- **Condensador**: genera electricidad pasiva mientras la luz está encendida.
- **Interruptor de pared**: añade físicamente un interruptor a la habitación.
- **Temporizador eléctrico**: automatiza ciclos y puede detenerse.

## Incidente

El miedo no existe al principio. El incidente solo puede activarse cuando se cumplen las tres condiciones:

- 72 ⚡ producidos en total;
- 14 encendidos;
- interruptor de pared instalado.

En el siguiente encendido válido la bombilla empieza a fallar:

1. varios parpadeos;
2. apagón forzado;
3. controles bloqueados temporalmente;
4. aparición breve de dos ojos;
5. vuelve la luz;
6. se descubre el recurso **Miedo (◉)** y el Archivo paranormal.

## Después del incidente

Cuando la luz está apagada:

- se genera miedo por segundo;
- el multiplicador aumenta con el tiempo a oscuras;
- pueden progresar capítulos de `El Observador`;
- solo avanza un capítulo por cada sesión de oscuridad.

El primer capítulo, `Primer contacto`, es el propio incidente. Los siguientes son:

1. Está más cerca.
2. No estaba solo.
3. La niña.
4. La mano.

## Habitación

La habitación comienza deliberadamente vacía. Se eliminaron puerta, ventana y mueble del MVP anterior. Los elementos deberán aparecer por progresión o ser comprados; en este MVP el primero es el interruptor de pared.

## Guardado

Se utiliza `localStorage` con la clave:

```text
angular-bombilla-horror-mvp2
```

Se usa una clave nueva para que las partidas del MVP anterior, donde el miedo existía desde el comienzo, no contaminen esta progresión.

## Arquitectura

La lógica está separada de la escena:

```text
src/app/game/
  game.models.ts
  game-data.ts
  game-state.service.ts
```

Esto permite sustituir más adelante la habitación HTML/SCSS por Angular Three / Three.js sin rehacer economía, progresión, guardado ni eventos.


## MVP 3 - habitación que recuerda

- El fallo eléctrico corrompe visualmente el HUD y deja la red sin lectura durante el apagón.
- Tras el capítulo `No estaba solo`, aparece una silla que el jugador nunca compró.
- La silla cambia de posición después del capítulo de la niña y termina volcada al completar la historia.
- La anomalía se deriva del progreso guardado, así que persiste al recargar sin añadir estado duplicado al save.
