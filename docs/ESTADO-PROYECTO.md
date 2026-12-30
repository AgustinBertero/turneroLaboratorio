# Estado del proyecto — Turnero LBC (30/12/2026)

Documento de sincronización: esta es la conversación completa del proyecto resumida para seguir desde cualquier PC (`agustin-mint2` o `agustin-mint`). Estado verificado en esta fecha: **gate 0 verde (84 tests), e2e Playwright 4/4, CI en GitHub verde**. Repo: https://github.com/AgustinBertero/turneroLaboratorio (`main`).

## Qué funciona hoy (probado)
- **POS (all-in-one VYSE P156)**: Ubuntu instalado, servicio systemd `turnos` (arranque solo), impresora ICOD por `/dev/lp0` con márgenes tear-off (sin cuchilla: el papel se rasga de costado; la pantalla lo indica), kiosco Chromium del turnero por servicio de usuario + watchdog por heartbeat.
- **Turnero**: 4 opciones (A: PAMI/IOSEP/Nobis/Municipalidad · B: Otras OS · C: Particulares · D: Consultas/retiros), letra/número grandes, ticket impreso, aviso “cortá el ticket hacia un costado”.
- **Llamadores**: secretaría por box (`demo-sec-N`) con apellido + envío a extracción; extracción por área única (`demo-ext`) eligiendo box 1/2/3. Reimpresión de ticket desde admin y llamador.
- **Salas (2 sticks Onn configurados y verificados)**: SALA general (`Turnos Sala`, IP banco `192.168.1.79`) y EXTRACCIÓN (`Turnos Extraccion`, MAC `88:42:d0:f1:bd:d4`, IP banco `192.168.1.80`). Fully Kiosk, tema claro, pantalla siempre encendida, solo Fully como app, notificaciones off, auto-reload. Vuelven solos a la sala tras reinicio vía watchdog por ADB desde el servidor (`deploy/turnos-stick-watchdog.sh`, timer en el POS).
- **Admin**: pestañas Dashboard (KPIs con derivados vs enviados a extracción separados, gráficos SVG, histórico 7/30 días, rango Desde/Hasta, CSV/PDF, en vivo, badge de impresora), Turnos (filtros Desde/Hasta + CSV + reimpresión + despacho), Filas/Boxes CRUD completo, Configuración (leyenda, impresora, preview, aviso de sala, cambio de PIN) y Respaldos locales.
- **Seguridad**: PIN con lockout (5 fallos → 60 s), auditoría (`/api/admin/auditoria`), rotación de tokens de box, logs JSON. Todas las rutas admin verificadas con guard; rutas de box con token.
- **CI**: GitHub Actions (typecheck + tests + build + Playwright) verde en cada push.

## Pendiente para el laboratorio (solo IPs/valores)
Seguir `docs/LAB-INSTALL.md`:
1. Reservas DHCP: POS (MAC `00:0e:c4:f6:ac:f8`), sticks por sus MAC.
2. POS: `git pull && npm install && npm run build && sudo bash deploy/install-pos.sh`; `STICKS="IP-SALA:5555 IP-EXT:5555"` en `/etc/turnos-sticks.conf`.
3. Sticks: Start URL de Fully → IP final del POS; etiquetas físicas en las cajitas.
4. Cambiar PIN admin (demo `123456`) y contraseña de Linux; rotar tokens demo de boxes; `Imprimir prueba` OK.

## Pendiente de producto (no bloquea el piloto)
- Backup **cifrado fuera del POS** (Drive/nube) + restore probado (hoy local en `data/backups/`).
- Outbox/sync a nube (spec E7): la nube como réplica de solo lectura.
- PIN de ajustes en el turnero.
- Fully PLUS (US$ 10,99/stick) solo si se quiere bloqueo absoluto sin depender del watchdog.

## Decisiones que no hay que reabrir sin motivo
Offline-first (POS = verdad, sin internet la LAN sigue); impresión USB/paralelo con fallback red; audio = chime (sin voz); impresión sin corte automático (tear-off); numeración por letra/día con reset 00:00.

## Sincronización entre PCs
- Código: GitHub `AgustinBertero/turneroLaboratorio` (`git pull` en `~/dev/turnos`).
- Contexto/negocio: vault Obsidian (Syncthing), nota `03-Clientes-Proyectos/Turnero-producto.md`.
- Este documento viaja en el repo: al abrir el proyecto en `agustin-mint`, leer primero `docs/ESTADO-PROYECTO.md` y `docs/LAB-INSTALL.md`.
