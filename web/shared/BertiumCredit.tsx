/** Crédito discreto — no compite con LBC. */
export function BertiumCredit({ className = "" }: { className?: string }) {
  return (
    <p className={`bertium-credit ${className}`.trim()}>
      Desarrollado por{" "}
      <a href="https://bertium.net/" target="_blank" rel="noopener noreferrer">
        Bertium
      </a>
    </p>
  );
}
