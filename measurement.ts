type Measurement =
  | { kind: "binary"; name: string; value: boolean }
  | { kind: "count"; name: string; value: number }
  | { kind: "quantity"; name: string; value: number; unit: string }
  | { kind: "rating"; name: string; value: number; scale: number }
  | { kind: "duration"; name: string; milliseconds: number };

function describe(m: Measurement): string {
  switch (m.kind) {
    case "binary":
      return `${m.name}: ${m.value ? "yes" : "no"}`;
    case "count":
      return `${m.name}: ${m.value}`;
    case "quantity":
      return `${m.name}: ${m.value} ${m.unit}`;
    case "rating":
      return `${m.name}: ${m.value}/${m.scale}`;
    case "duration":
      return `${m.name}: ${m.milliseconds}ms`;
    default: {
      const _exhaustive: never = m;
      return _exhaustive;
    }
  }
}
