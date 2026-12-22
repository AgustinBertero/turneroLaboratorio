import { expect, type APIRequestContext } from "@playwright/test";

export async function filaId(
  request: APIRequestContext,
  letra: string,
): Promise<string> {
  const res = await request.get("/api/filas");
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as {
    filas: Array<{ id: string; letra: string }>;
  };
  const fila = body.filas.find((f) => f.letra === letra);
  expect(fila, `fila ${letra}`).toBeTruthy();
  return fila!.id;
}

export async function emitir(
  request: APIRequestContext,
  letra: string,
): Promise<string> {
  const res = await request.post("/api/turnos", {
    data: { filaId: await filaId(request, letra) },
  });
  expect(res.ok()).toBeTruthy();
  const body = (await res.json()) as { turno: { numeroPublico: string } };
  return body.turno.numeroPublico;
}

export async function boxId(
  request: APIRequestContext,
  token: string,
): Promise<string> {
  const res = await request.get(`/api/boxes/by-token/${token}`);
  expect(res.ok()).toBeTruthy();
  return ((await res.json()) as { box: { id: string } }).box.id;
}
