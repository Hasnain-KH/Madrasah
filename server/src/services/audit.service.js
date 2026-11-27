import { AuditLog } from '../models/AuditLog.js';

// Best-effort audit trail. Audit failure must never break the primary operation.
export async function recordAudit({ req, action, resourceType, resourceId, details }) {
  try {
    await AuditLog.create({
      actor: req?.user?._id,
      actorRole: req?.user?.role,
      action,
      resourceType,
      resourceId,
      details,
      ip: req?.ip,
      userAgent: req?.headers?.['user-agent'],
    });
  } catch (error) {
    if (process.env.NODE_ENV !== 'test') {
      // eslint-disable-next-line no-console
      console.error('[audit] failed to write audit log', error.message);
    }
  }
}
