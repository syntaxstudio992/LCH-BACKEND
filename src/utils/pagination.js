/**
 * Parses pagination and safe sort parameters against an explicit allow-list.
 * @param {Record<string, unknown>} query
 * @param {string[]} allowedSortFields
 * @param {string} defaultSort
 */
function parsePagination(query = {}, allowedSortFields = ['createdAt'], defaultSort = '-createdAt') {
  const rawPage = Number.parseInt(String(query.page || '1'), 10);
  const rawLimit = Number.parseInt(String(query.limit || '20'), 10);

  const page = Number.isFinite(rawPage) && rawPage >= 1 ? rawPage : 1;
  const limit = Number.isFinite(rawLimit) && rawLimit >= 1 ? Math.min(rawLimit, 100) : 20;
  const skip = (page - 1) * limit;

  let sort = defaultSort;
  if (typeof query.sort === 'string' && query.sort.trim()) {
    const requested = query.sort.trim();
    const isDesc = requested.startsWith('-');
    const field = isDesc ? requested.slice(1) : requested;
    if (allowedSortFields.includes(field)) {
      sort = requested;
    }
  }

  return { page, limit, skip, sort };
}

function buildPaginationMeta({ total, page, limit }) {
  const totalPages = Math.max(1, Math.ceil(total / limit));
  return {
    total,
    page,
    limit,
    totalPages,
    hasNext: page < totalPages,
    hasPrev: page > 1,
  };
}

module.exports = {
  parsePagination,
  buildPaginationMeta,
};
