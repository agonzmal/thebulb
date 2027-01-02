# Bombilla Horror Tycoon · MVP 4.3

Corrección visual y optimización sobre MVP 4.2.

## Iluminación corregida

- La habitación mantiene detalle visible con la luz apagada: suelo y paredes se distinguen de forma tenue.
- El evento del hombre atado recibe una luz narrativa fría propia cuando aparece en oscuridad, sin iluminar toda la habitación.
- El foco del evento sigue la posición de la silla, por lo que funciona también cuando la historia mueve el objeto.
- Suelo, paredes, silla, ropa y saco usan materiales algo más legibles manteniendo una estética oscura.
- Se elimina el gran óvalo/mancha negra bajo la bombilla: cable, casquillo, cristal y filamento ya no proyectan sombras desde una luz situada dentro de la luminaria.

## Optimización

- La PointLight de la bombilla ya no genera sombras cúbicas (6 shadow passes por actualización).
- Solo el SpotLight principal genera sombras y su mapa baja a 512x512.
- Las sombras se desactivan completamente mientras la bombilla está apagada.
- DPR del WebGLRenderer limitado a 1.5.
- Menos segmentos en geometrías redondas que no necesitan tanta resolución.
- La escena Three.js deja de renderizar continuamente a 60 FPS: solo renderiza al cambiar estado o tamaño.
- El bucle de economía/eventos pasa de requestAnimationFrame a 10 Hz usando delta time.
- Liberación de geometrías/materiales sin repetir disposals al destruir la escena.

## Probar el evento

Con `ng serve`:

1. Abre `DEV`.
2. En `Eventos`, lanza `3 · La silla`.
3. A oscuras debe distinguirse el hombre atado y el saco gracias a una iluminación fría muy tenue.
4. Enciende la luz.
5. El hombre desaparece y queda únicamente la silla.

No hay dependencias nuevas.

```bash
ng serve
```
