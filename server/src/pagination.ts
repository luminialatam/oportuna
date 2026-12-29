/** Pagination metadata for a count measured before applying LIMIT. */
export function pagination(total: number, page: number, pageSize: number) {
  return { total, page, pageSize, pages: Math.ceil(total / pageSize) };
}
