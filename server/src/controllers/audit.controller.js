import { AuditLog } from '../models/AuditLog.js';
import { User } from '../models/User.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden } from '../utils/apiError.js';
import { buildDateFilter, getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';
import { streamExcel } from '../services/document.service.js';

const escapeRegex = (value) => String(value).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function auditFilter(req) {
  const filter = {};
  if (req.query.actor && /^[0-9a-fA-F]{24}$/.test(req.query.actor)) filter.actor = req.query.actor;
  if (req.query.action) filter.action = { $regex: escapeRegex(req.query.action), $options: 'i' };
  if (req.query.resourceType) filter.resourceType = { $regex: escapeRegex(req.query.resourceType), $options: 'i' };
  if (req.query.resourceId && /^[0-9a-fA-F]{24}$/.test(req.query.resourceId)) filter.resourceId = req.query.resourceId;
  const dates = buildDateFilter(req.query);
  if (dates) filter.createdAt = dates;
  if (req.query.search) {
    filter.$or = [
      { action: { $regex: escapeRegex(req.query.search), $options: 'i' } },
      { resourceType: { $regex: escapeRegex(req.query.search), $options: 'i' } },
    ];
  }
  return filter;
}

export const listAuditLogs = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { page, limit, skip } = getPagination(req.query);
  const filter = auditFilter(req);
  const [items, total] = await Promise.all([
    AuditLog.find(filter)
      .populate('actor', 'name email role')
      .sort({ createdAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    AuditLog.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const auditSummary = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const since = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
  const [byAction, byResource, total] = await Promise.all([
    AuditLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$action', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
      { $limit: 15 },
    ]),
    AuditLog.aggregate([
      { $match: { createdAt: { $gte: since } } },
      { $group: { _id: '$resourceType', count: { $sum: 1 } } },
      { $sort: { count: -1 } },
    ]),
    AuditLog.countDocuments(),
  ]);
  return sendSuccess(res, {
    total,
    last30Days: { byAction, byResource },
  });
});

export const auditActors = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const users = await User.find({}).select('name email role').sort({ name: 1 }).limit(300).lean();
  return sendSuccess(res, users);
});

export const exportAuditPdf = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const logs = await AuditLog.find(auditFilter(req)).sort({ createdAt: -1 }).limit(500).lean();
  streamPdf(res, 'audit-logs.pdf', (doc) => {
    pdfHeading(doc, 'Audit Log Report', 'Append-only administrative activity record.');
    pdfTable(doc, {
      headers: ['When', 'Actor role', 'Action', 'Resource', 'Details'],
      widths: [95, 70, 145, 100, 135],
      rows: logs.map((item) => [
        new Date(item.createdAt).toISOString().slice(0, 16).replace('T', ' '),
        item.actorRole || '—',
        item.action,
        `${item.resourceType}${item.resourceId ? `:${String(item.resourceId).slice(-6)}` : ''}`,
        item.details ? JSON.stringify(item.details).slice(0, 120) : '—',
      ]),
    });
  });
  await recordAudit({ req, action: 'AUDIT_EXPORTED', resourceType: 'AuditLog' });
});

export const exportAuditExcel = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const logs = await AuditLog.find(auditFilter(req)).sort({ createdAt: -1 }).limit(2000).lean();
  await streamExcel(res, 'audit-logs.xlsx', async (workbook) => {
    const sheet = workbook.addWorksheet('Audit Logs');
    sheet.columns = [
      { header: 'Timestamp', key: 'time', width: 22 },
      { header: 'Actor', key: 'actor', width: 24 },
      { header: 'Role', key: 'role', width: 14 },
      { header: 'Action', key: 'action', width: 30 },
      { header: 'Resource type', key: 'resourceType', width: 24 },
      { header: 'Resource id', key: 'resourceId', width: 26 },
      { header: 'Details (JSON)', key: 'details', width: 60 },
    ];
    logs.forEach((item) => sheet.addRow({
      time: new Date(item.createdAt).toISOString(),
      actor: String(item.actor || ''),
      role: item.actorRole,
      action: item.action,
      resourceType: item.resourceType,
      resourceId: String(item.resourceId || ''),
      details: item.details ? JSON.stringify(item.details) : '',
    }));
  });
  await recordAudit({ req, action: 'AUDIT_EXPORTED_EXCEL', resourceType: 'AuditLog' });
});
