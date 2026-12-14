# Spec — Flujo Javier (filas + apellido + extracción)

## Problema
Turnero con P/E/R/C no refleja el lab: 4 grupos de obras, secretaría y después extracción con mismo número y apellido.

## Resultado
1. Turnero (4 botones): **PAMI / IOSEP / Nobis / Municipalidad** (juntos), Otras OS, Particulares, Consultas/retiros.
2. Letras: A (grupo PAMI…), B (otras OS), C (particulares), D (consultas/retiros). Contador **por letra**.
3. 7 boxes: Secretaría 1–4 + Extracción 1–3 (tokens demo).
4. Tras ingreso: asignar apellido; enviar a cola extracción (mismo `numero_publico`); llamar en box de extracción elegido.
5. Sala muestra número + apellido + box.

## Fuera de alcance
Nube, menú profundo, PIN turnero, publicidad, WhatsApp.

## Diseño
- `filas.letra` no unique; `contadores_dia(fecha, letra)`.
- `turnos.apellido`; fase implícita vía fila (ingreso vs extracción).
- `boxes.tipo` = `secretaria` | `extraccion`.
- Fila oculta/activa **Extracción** (letra X, no en turnero) para segunda espera.
- API admin/box: `PATCH apellido`, `POST enviar-extraccion`, `POST llamar-turno` `{ turnoId }`.

## Pruebas
Unit dominio: contador A compartido; apellido; enviar extracción conserva número; llamar en box. API + gate 0.
