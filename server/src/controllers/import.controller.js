import { ImportBatch } from '../models/ImportBatch.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, notFound, payloadTooLarge } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { buildTemplateWorkbook, commitImport, previewImport } from '../services/import.service.js';
import { recordAudit } from '../services/audit.service.js';
import { streamExcel } from '../services/document.service.js';

const MAX_PREVIEW_RESPONSE_BYTES = 4 * 1024 * 1024;

export const preview = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const result = await previewImport(req.body);
  const batch = new ImportBatch({
    type: req.body.type,
    fileName: req.body.fileName,
    uploadedBy: req.user._id,
    rows: result.rows,
    issues: result.errors,
    summary: result.summary,
    expiresAt: new Date(Date.now() + 30 * 60 * 1000),
  });
  const responseData = {
    batchId: batch._id,
    type: batch.type,
    fileName: batch.fileName,
    rows: result.rows,
    issues: result.errors,
    summary: result.summary,
    expiresAt: batch.expiresAt,
  };
  if (Buffer.byteLength(JSON.stringify({ success: true, data: responseData }), 'utf8') > MAX_PREVIEW_RESPONSE_BYTES) {
    throw payloadTooLarge('Import preview is too large to return safely. Split the file into smaller batches.');
  }
  await batch.save();
  await recordAudit({
    req,
    action: 'IMPORT_PREVIEWED',
    resourceType: 'ImportBatch',
    resourceId: batch._id,
    details: { type: batch.type, fileName: batch.fileName, ...result.summary },
  });
  return sendSuccess(res, responseData);
});

export const commit = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const batch = await ImportBatch.findOne({ _id: req.body.batchId, uploadedBy: req.user._id });
  if (!batch) throw notFound('Import preview not found');
  const result = await commitImport(batch, req.user._id);
  await recordAudit({
    req,
    action: 'IMPORT_COMMITTED',
    resourceType: 'ImportBatch',
    resourceId: batch._id,
    details: { type: batch.type, fileName: batch.fileName, summary: result.summary },
  });
  return sendSuccess(res, { batchId: batch._id, ...result });
});

export const listImports = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { page, limit, skip } = getPagination(req.query);
  const [items, total] = await Promise.all([
    ImportBatch.find({}).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    ImportBatch.countDocuments({}),
  ]);
  return sendSuccess(res, items.map((item) => ({ ...item, rows: undefined })), 200, paginationMeta(total, page, limit));
});

export const getImport = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const batch = await ImportBatch.findById(req.params.id).lean();
  if (!batch) throw notFound('Import preview not found');
  return sendSuccess(res, batch);
});

export const downloadTemplate = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const type = String(req.params.type || '').toLowerCase();
  const workbook = await buildTemplateWorkbook(type);
  await streamExcel(res, `${type}-import-template.xlsx`, async (target) => {
    const source = workbook.worksheets[0];
    const sheet = target.addWorksheet(source.name);
    source.eachRow((row) => sheet.addRow(row.values.slice(1)));
    sheet.getRow(1).font = { bold: true };
  });
  await recordAudit({ req, action: 'IMPORT_TEMPLATE_DOWNLOADED', resourceType: 'ImportBatch', details: { type } });
});

export const downloadErrorReport = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const batch = await ImportBatch.findById(req.params.id).lean();
  if (!batch) throw notFound('Import preview not found');
  await streamExcel(res, `${batch.type}-import-errors.xlsx`, async (workbook) => {
    const sheet = workbook.addWorksheet('Errors');
    sheet.columns = [
      { header: 'Row', key: 'row', width: 10 },
      { header: 'Field', key: 'field', width: 28 },
      { header: 'Error', key: 'message', width: 70 },
    ];
    (batch.issues || []).forEach((item) => sheet.addRow(item));
  });
  await recordAudit({
    req,
    action: 'IMPORT_ERROR_REPORT_DOWNLOADED',
    resourceType: 'ImportBatch',
    resourceId: batch._id,
  });
});
