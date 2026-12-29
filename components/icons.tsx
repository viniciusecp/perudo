// Line icons from the design. All are decorative: buttons carry their own labels.

const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

export function BackIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2.25" {...stroke}>
      <path d="M15 5l-7 7 7 7" />
    </svg>
  );
}

export function HelpIcon() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" strokeWidth="2" {...stroke}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M9.3 9.2a2.8 2.8 0 1 1 4 2.6c-.9.4-1.3 1-1.3 1.9" />
      <path d="M12 17h.01" />
    </svg>
  );
}

export function PlayersIcon() {
  return (
    <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" strokeWidth="2" {...stroke}>
      <circle cx="9" cy="8" r="3.6" />
      <path d="M2.5 20c0-3.6 2.9-6 6.5-6s6.5 2.4 6.5 6" />
      <path d="M15.5 4.8a3.6 3.6 0 0 1 0 6.4M18 14.6c2.2.8 3.5 2.8 3.5 5.4" />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2.25" {...stroke}>
      <path d="M6 6l12 12M18 6L6 18" />
    </svg>
  );
}

export function MinusIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2.5" {...stroke}>
      <path d="M5 12h14" />
    </svg>
  );
}

export function EqualsIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2.5" {...stroke}>
      <path d="M5 9h14M5 15h14" />
    </svg>
  );
}

export function PlusIcon() {
  return (
    <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" strokeWidth="2.5" {...stroke}>
      <path d="M5 12h14M12 5v14" />
    </svg>
  );
}

export function InfoIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" strokeWidth="2" {...stroke}>
      <circle cx="12" cy="12" r="9.5" />
      <path d="M12 7.5v5.5M12 16.5h.01" />
    </svg>
  );
}

export function ShareIcon() {
  return (
    <svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" strokeWidth="2.25" {...stroke}>
      <path d="M12 15V4M8 7.5L12 3.5l4 4M5 12.5V19a1.5 1.5 0 0 0 1.5 1.5h11A1.5 1.5 0 0 0 19 19v-6.5" />
    </svg>
  );
}

export function CheckIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" strokeWidth="3.5" {...stroke}>
      <path d="M5 12.5l4.5 4.5L19 7.5" />
    </svg>
  );
}
