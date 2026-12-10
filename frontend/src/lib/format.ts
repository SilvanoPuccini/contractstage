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
