# Publicidad sala

1. Poné JPG/PNG acá (ej. `lab-1.jpg`).
2. Listalos en `manifest.json`:

```json
{
  "intervalMs": 12000,
  "images": ["/ads/lab-1.jpg", "/ads/lab-2.jpg"]
}
```

3. `sudo systemctl restart turnos` (o solo recargar sala si ya son estáticos).

Sin imágenes: la sala muestra un slot con el logo LBC.
