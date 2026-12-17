export function sendSuccess(res, data, statusCode = 200, meta = undefined) {
  const body = { success: true, data };
  if (meta) body.meta = meta;
  return res.status(statusCode).json(body);
}

// For operations that completed but failed at an external boundary. The
// persisted record is still returned so callers can inspect what happened,
// while the envelope must never claim success.
export function sendFailure(res, data, statusCode = 500, message = 'Request failed') {
  return res.status(statusCode).json({ success: false, data, error: { message } });
}

export function getPagination(query = {}) {
  const page = Math.max(Number.parseInt(query.page, 10) || 1, 1);
  const limit = Math.min(Math.max(Number.parseInt(query.limit, 10) || 20, 1), 200);
  const skip = (page - 1) * limit;
  return { page, limit, skip };
}

export function paginationMeta(total, page, limit) {
  return {
    total,
    page,
    limit,
    pages: Math.ceil(total / limit) || 0,
    hasNext: page * limit < total,
    hasPrev: page > 1,
  };
}

export function parseDate(value) {
  if (!value) return undefined;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export function monthRange(year, month) {
  const y = Number.parseInt(year, 10);
  const m = Number.parseInt(month, 10);
  if (!Number.isFinite(y) || !Number.isFinite(m) || m < 1 || m > 12) return null;
  return {
    from: new Date(Date.UTC(y, m - 1, 1)),
    to: new Date(Date.UTC(y, m, 0, 23, 59, 59, 999)),
  };
}

export function yearRange(year) {
  const y = Number.parseInt(year, 10);
  if (!Number.isFinite(y)) return null;
  return {
    from: new Date(Date.UTC(y, 0, 1)),
    to: new Date(Date.UTC(y, 11, 31, 23, 59, 59, 999)),
  };
}

// Builds a date filter shared by historical report endpoints.
export function buildDateFilter(query) {
  const filter = {};
  if (query.from || query.to) {
    if (query.from) filter.$gte = new Date(query.from);
    if (query.to) {
      const to = new Date(query.to);
      if (!Number.isNaN(to.getTime())) to.setUTCHours(23, 59, 59, 999);
      filter.$lte = to;
    }
    return Object.keys(filter).length ? filter : undefined;
  }
  if (query.month && query.year) {
    const range = monthRange(query.year, query.month);
    if (range) return { $gte: range.from, $lte: range.to };
  }
  if (query.year) {
    const range = yearRange(query.year);
    if (range) return { $gte: range.from, $lte: range.to };
  }
  if (query.academicYear) {
    const y = Number.parseInt(query.academicYear, 10);
    if (Number.isFinite(y)) {
      return { $gte: new Date(Date.UTC(y, 6, 1)), $lte: new Date(Date.UTC(y + 1, 5, 30, 23, 59, 59, 999)) };
    }
  }
  return undefined;
}
