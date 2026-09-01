export type BinaryMeasurement = {
  kind: "binary";
  value: boolean;
  label?: string;
};

export type CountMeasurement = {
  kind: "count";
  value: number;
  unit?: string;
  label?: string;
};

export type QuantityMeasurement = {
  kind: "quantity";
  value: number;
  unit: string;
  label?: string;
};

export type RatingMeasurement = {
  kind: "rating";
  value: number;
  max: number;
  label?: string;
};

export type DurationMeasurement = {
  kind: "duration";
  milliseconds: number;
  label?: string;
};

export type Measurement =
  | BinaryMeasurement
  | CountMeasurement
  | QuantityMeasurement
  | RatingMeasurement
  | DurationMeasurement;

function assertNever(x: never): never {
  throw new Error(`Unexpected measurement kind: ${JSON.stringify(x)}`);
}

function formatDuration(ms: number): string {
  if (ms < 1000) return `${ms}ms`;
  const seconds = ms / 1000;
  if (seconds < 60) return `${seconds.toFixed(1)}s`;
  const minutes = Math.floor(seconds / 60);
  const rest = Math.round(seconds % 60);
  return `${minutes}m ${rest}s`;
}

export function describe(m: Measurement): string {
  const prefix = m.label ? `${m.label}: ` : "";
  switch (m.kind) {
    case "binary":
      return `${prefix}${m.value ? "yes" : "no"}`;
    case "count":
      return `${prefix}${m.value}${m.unit ? ` ${m.unit}` : ""}`;
    case "quantity":
      return `${prefix}${m.value} ${m.unit}`;
    case "rating":
      return `${prefix}${m.value}/${m.max}`;
    case "duration":
      return `${prefix}${formatDuration(m.milliseconds)}`;
    default:
      return assertNever(m);
  }
}
