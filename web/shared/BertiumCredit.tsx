/** Crédito discreto — texto plano (no clickeable en táctil). */
export function BertiumCredit({ className = "" }: { className?: string }) {
  return (
    <p className={`bertium-credit ${className}`.trim()} aria-hidden="true">
      Desarrollado por Bertium
    </p>
  );
}
