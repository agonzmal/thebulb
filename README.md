# Angular Bombilla - v5

Pantalla interactiva de una bombilla con interruptor de cuerda física.

## Cambios de estabilidad en v5

- La longitud extra de la cuerda ya no usa un muelle con velocidad propia: vuelve de forma monotónica y no puede rebotar por encima de sus límites.
- Simulación a paso fijo de 60 Hz para evitar explosiones físicas cuando un frame tarda más de lo normal.
- Límite de velocidad por punto y de velocidad transferida al soltar.
- Correcciones de restricciones limitadas por iteración para evitar desplazamientos gigantes.
- Longitud total limitada siempre entre la longitud natural y el máximo permitido.
- Todos los puntos quedan confinados al área física/renderizable.
- Validación anti-NaN/Infinity y recuperación automática al estado estable si la simulación entra en un estado inválido.
- El SVG nunca recibe coordenadas descontroladas, evitando polígonos, manchas o desapariciones del render.

## Ejecutar

```bash
npm install
npm start
```
