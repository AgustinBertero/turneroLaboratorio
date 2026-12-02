import type { TurnosService, Turno } from "../domain/turnos.js";
import type { EscPosPrinter } from "./printer.js";
import { buildTicketEscPos, type TicketColumns } from "./ticket.js";

export type EmitirConImpresionInput = {
  service: TurnosService;
  filaId: string;
  printer: EscPosPrinter;
  columns: TicketColumns;
  personasAdelante: number;
  leyenda: string;
  labNombre: string;
};

export type EmitirConImpresionResult = {
  turno: Turno;
  printError: string | null;
};

export async function emitirConImpresion(
  input: EmitirConImpresionInput,
): Promise<EmitirConImpresionResult> {
  const turno = input.service.emitir(input.filaId);
  const bytes = buildTicketEscPos(
    {
      numeroPublico: turno.numeroPublico,
      filaNombre: input.service.getFilaNombre(input.filaId),
      emitidoEn: new Date(turno.emitidoEn),
      personasAdelante: input.personasAdelante,
      leyenda: input.leyenda,
      labNombre: input.labNombre,
    },
    input.columns,
  );

  try {
    await input.printer.print(bytes);
    const updated = input.service.setImpreso(turno.id, true);
    return { turno: updated, printError: null };
  } catch (err) {
    const updated = input.service.setImpreso(turno.id, false);
    const message = err instanceof Error ? err.message : String(err);
    return { turno: updated, printError: message };
  }
}
