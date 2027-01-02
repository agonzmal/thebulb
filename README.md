# Bombilla Horror Tycoon · MVP 4.2

Esta versión mantiene Three.js directo dentro de Angular y añade dos mejoras orientadas a desarrollo y legibilidad visual.

## Iluminación 3D

- Materiales de suelo, paredes y techo más claros.
- Mayor luz ambiental cuando la bombilla está encendida.
- `PointLight` más potente alrededor de la bombilla.
- Nuevo `SpotLight` cálido dirigido al suelo para que el haz ilumine realmente la habitación.
- Cámara ligeramente inclinada hacia el suelo para mejorar la lectura espacial.
- En oscuridad se conserva una cantidad mínima de luz ambiental; sigue siendo oscura, pero no un canvas negro absoluto.

## Herramientas DEV

Con `ng serve` aparece un botón `DEV` en la esquina inferior derecha. El panel no se muestra en modo producción.

Permite:

- Añadir +100 / +1000 de electricidad.
- Maximizar todas las mejoras eléctricas.
- Preparar los requisitos del incidente.
- Reproducir el incidente que descubre el miedo.
- Desbloquear miedo instantáneamente.
- Añadir miedo.
- Lanzar directamente cualquiera de los capítulos paranormales.
- Forzar luz encendida/apagada.
- Reiniciar la partida.

Para probar el evento de la silla, abre `DEV > Eventos > 3 La silla`. La habitación se apaga y aparece el hombre atado. Enciende la luz con la cuerda, el interruptor o el botón DEV para completar el evento y dejar la silla sola.

## Ejecutar

No hay dependencias nuevas respecto a MVP 4.1.

```bash
npm start
```
