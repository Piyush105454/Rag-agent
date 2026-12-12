export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 36 36"
      fill="#25215f"
      aria-hidden="true"
    >
      <path d="M3 6 21 1v29L3 35z" />
      <path d="M13 6 31 1v8l-18 5zm0 11 15-4v7l-15 4z" fill="#6853f5" />
      <path d="m11 6 2-.55v27L11 33z" fill="#fff" />
    </svg>
  );
}
export function Brand() {
  return (
    <a className="wordmark" href="/" aria-label="Folio home">
      <Mark />
      Folio
    </a>
  );
}
