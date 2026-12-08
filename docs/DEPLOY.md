# DEPLOY — P156 (etapa 8, mínimo)

POS: Ubuntu 26.04.1 en VYSE P156. Usuario demo lab: `laboratorio-bioqu-mico-central`.  
App: `~/apps/turnos`. Impresora: **ICOD T58K2** → `/dev/lp0` (paralelo).

## Una vez (código)

```bash
cd ~/apps/turnos
git pull
npm install
npm run build
```

## Permanente: servicio + permisos lp

```bash
cd ~/apps/turnos
sudo bash deploy/install-pos.sh
```

Verificar:

```bash
systemctl status turnos
journalctl -u turnos -n 30 --no-pager
# debe decir: printer=usb
curl -s http://127.0.0.1:8787/turnero/ | head
```

Parar manual `npm start` si quedó otra terminal abierta (`Ctrl+C`).

## Actualizar app

```bash
cd ~/apps/turnos
git pull
npm install
npm run build
sudo systemctl restart turnos
```

## Kiosk Chromium (siguiente)

Autologin + Chromium a `http://127.0.0.1:8787/turnero/` — pendiente etapa kiosk.

## Sala / llamadores en LAN

- Misma wifi/cable que el POS (no hace falta internet WAN).
- Android a veces muestra “Sin conexión a internet” por no tener fibra: **ignorar** si `http://IP-POS:8787/sala/` carga.
- Dos TVs: `http://IP-POS:8787/sala/secretaria/` y `http://IP-POS:8787/sala/extraccion/` (o `/sala/` para ambas).
- Voz sala: un WAV por llamado (`/api/sala/anuncio/…`), generado en el POS (Piper si hay `PIPER`+`PIPER_MODEL`; si no, concat de `web/public/voz/`). Silencio 500 ms al inicio. Cache SW `lbc-sala-voz-v6`.
- Publicidad: imágenes en `web/public/ads/` + lista en `ads/manifest.json` (ver README ahí).

## Notas

- `.env` en disco **no** lo lee Node hoy; el servicio systemd inyecta `PRINTER_*`.
- Sin cuchilla: ticket con márgenes tear-off.
- MAC Ethernet para DHCP fijo: ver bitácora `HARDWARE-CHECK.md`.
