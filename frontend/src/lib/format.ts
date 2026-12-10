// Display helpers. Amounts are whole units of the project's stablecoin.

const number = new Intl.NumberFormat("en-US");
const date = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric" });
const dateTime = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "UTC",
  timeZoneName: "short",
});

export const amount = (value: bigint | number) => number.format(value);
export const day = (ms: number) => date.format(new Date(ms));
export const moment = (ms: number) => dateTime.format(new Date(ms));
export const short = (hex: string, n = 8) => (hex.length > 2 * n ? `${hex.slice(0, n)}…${hex.slice(-4)}` : hex);

export function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "object" && error !== null && "info" in error) return String((error as { info: unknown }).info);
  return String(error);
}

/** What a project's on-chain status means to an investor. */
export const STATUS_LABEL: Record<string, string> = {
  Raising: "Raising funds",
  Building: "Under construction",
  Completed: "Delivered",
  Failed: "Stopped, refunds open",
};

/** "Casa Nogal — 8 townhouses" → title "Casa Nogal", kind "8 townhouses". */
export function splitName(name: string): { title: string; kind: string | null } {
  const at = name.indexOf(" — ");
  return at < 0 ? { title: name, kind: null } : { title: name.slice(0, at), kind: name.slice(at + 3) };
}
