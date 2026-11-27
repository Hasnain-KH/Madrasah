import { BackupRecord } from '../models/BackupRecord.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendFailure, sendSuccess } from '../utils/http.js';
import { notifyAdmins } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

function configReason() {
  if (env.backup.provider === 'none' || !env.backup.configured) {
    return 'BACKUP_PROVIDER=webhook, BACKUP_WEBHOOK_URL and BACKUP_WEBHOOK_TOKEN must be configured on the server';
  }
  return null;
}

function sanitize(value, max = 300) {
  return String(value || '').replace(/https?:\/\/\S+/gi, '[redacted]').slice(0, max);
}

async function callProvider(action, payload, timeoutMs = 15000) {
  const reason = configReason();
  if (reason) return { ok: false, reason };
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(env.backup.webhookUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${env.backup.webhookToken}`,
      },
      body: JSON.stringify({ action, ...payload }),
      signal: controller.signal,
    });
    if (!response.ok) return { ok: false, reason: `Backup provider returned HTTP ${response.status}` };
    const result = await response.json().catch(() => ({}));
    return {
      ok: result.ok === true,
      reason: result.ok === true ? null : sanitize(result.reason || result.error || 'Backup provider rejected the request'),
      checksum: typeof result.checksum === 'string' ? result.checksum.slice(0, 200) : undefined,
      sizeBytes: Number.isFinite(Number(result.sizeBytes)) && Number(result.sizeBytes) >= 0 ? Number(result.sizeBytes) : undefined,
    };
  } catch (error) {
    return { ok: false, reason: error.name === 'AbortError' ? 'Backup provider timed out' : 'Backup provider could not be reached' };
  } finally {
    clearTimeout(timer);
  }
}

export const backupConfig = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  return sendSuccess(res, {
    provider: env.backup.provider,
    configured: Boolean(env.backup.configured),
    restoreEnabled: Boolean(env.backup.restoreEnabled),
    reason: configReason(),
  });
});

export const listBackups = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.query.status) filter.status = String(req.query.status).slice(0, 20);
  const [items, total] = await Promise.all([
    BackupRecord.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
    BackupRecord.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const triggerBackup = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const record = await BackupRecord.create({
    provider: env.backup.configured ? 'webhook' : 'none',
    operation: 'backup',
    status: 'failed',
    triggeredBy: req.user._id,
    startedAt: new Date(),
  });
  const result = await callProvider('backup', { backupId: String(record._id), reason: req.body.reason || '' });
  record.finishedAt = new Date();
  if (result.ok) {
    record.status = 'succeeded';
    if (result.checksum) record.checksum = result.checksum;
    if (result.sizeBytes !== undefined) record.sizeBytes = result.sizeBytes;
  } else {
    record.errorMessage = sanitize(result.reason, 500);
    await notifyAdmins({
      type: 'backup_failed',
      title: 'Backup failed',
      message: record.errorMessage,
      relatedId: record._id,
      relatedModel: 'BackupRecord',
      link: '/admin/backups',
    });
  }
  await record.save();
  await recordAudit({
    req,
    action: result.ok ? 'BACKUP_SUCCEEDED' : 'BACKUP_FAILED',
    resourceType: 'BackupRecord',
    resourceId: record._id,
    details: { status: record.status },
  });
  if (!result.ok) {
    return sendFailure(res, record, 502, record.errorMessage || 'Backup failed');
  }
  return sendSuccess(res, record, 201);
});

export const verifyBackup = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const record = await BackupRecord.findById(req.params.id);
  if (!record) throw notFound('Backup record not found');
  if (record.status !== 'succeeded') throw conflict('Only a succeeded backup can be verified');
  const result = await callProvider('verify', { backupId: String(record._id) });
  record.verification = {
    verifiedAt: new Date(),
    verifiedBy: req.user._id,
    result: result.ok,
    detail: result.ok ? 'Provider confirmed backup integrity' : sanitize(result.reason, 500),
  };
  if (result.ok) record.status = 'verified';
  await record.save();
  await recordAudit({
    req,
    action: result.ok ? 'BACKUP_VERIFIED' : 'BACKUP_VERIFICATION_FAILED',
    resourceType: 'BackupRecord',
    resourceId: record._id,
    details: { result: result.ok },
  });
  if (!result.ok) {
    return sendFailure(res, record, 502, record.verification?.detail || 'Backup verification failed');
  }
  return sendSuccess(res, record);
});

export const restoreBackup = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const record = await BackupRecord.findById(req.params.id);
  if (!record) throw notFound('Backup record not found');
  if (!env.backup.restoreEnabled || !env.backup.configured) {
    throw conflict('Restore is disabled. Set ALLOW_RESTORE=true and configure the backup webhook explicitly.');
  }
  if (record.status !== 'verified' || record.verification?.result !== true) {
    throw conflict('A verified backup is required before restore');
  }
  if (record.restore?.result === true) throw conflict('This backup has already been restored');

  const result = await callProvider('restore', {
    backupId: String(record._id),
    checksum: record.checksum,
    reason: sanitize(req.body.reason, 500),
  });
  record.restore = {
    attemptedAt: new Date(),
    attemptedBy: req.user._id,
    authorized: true,
    result: result.ok,
    detail: result.ok ? 'Provider confirmed restore' : sanitize(result.reason, 500),
  };
  await record.save();
  await recordAudit({
    req,
    action: result.ok ? 'RESTORE_COMPLETED' : 'RESTORE_FAILED',
    resourceType: 'BackupRecord',
    resourceId: record._id,
    details: { result: result.ok, reason: req.body.reason },
  });
  if (!result.ok) {
    return sendFailure(res, record, 502, record.restore?.detail || 'Restore failed');
  }
  return sendSuccess(res, record);
});
