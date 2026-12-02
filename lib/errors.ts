export class Problem extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export function requireValue<T>(value: T, message = "Record not found"): NonNullable<T> {
  if (value == null) throw new Problem(404, message);
  return value;
}
export function check(condition: unknown, message: string, status = 422): asserts condition {
  if (!condition) throw new Problem(status, message);
}
