import type { Model, FilterQuery } from "mongoose";
import type { Filters } from "./validation";
export function plain<T>(value: unknown): T {
  return JSON.parse(JSON.stringify(value)) as T;
}
export function literalSearch(text: string) {
  return new RegExp(text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i");
}
export async function page<T>(
  model: Model<T>,
  match: FilterQuery<T>,
  filters: Filters,
  select?: string,
  sort?: Record<string, 1 | -1>,
) {
  const query = model
    .find(match)
    .sort(sort ?? { _id: -1 })
    .skip((filters.page - 1) * filters.limit)
    .limit(filters.limit);
  if (select) query.select(select);
  const [items, total] = await Promise.all([query.lean(), model.countDocuments(match)]);
  return { items, total, page: filters.page, limit: filters.limit };
}
