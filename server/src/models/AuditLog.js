import mongoose from 'mongoose';

const auditLogSchema = new mongoose.Schema(
  {
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String },
    action: { type: String, required: true, trim: true, maxlength: 120 },
    resourceType: { type: String, required: true, trim: true, maxlength: 80 },
    resourceId: { type: mongoose.Schema.Types.ObjectId },
    details: { type: mongoose.Schema.Types.Mixed },
    ip: { type: String },
    userAgent: { type: String },
  },
  { timestamps: true, versionKey: false },
);

auditLogSchema.index({ actor: 1, createdAt: -1 });
auditLogSchema.index({ action: 1, createdAt: -1 });
auditLogSchema.index({ resourceType: 1, resourceId: 1 });
auditLogSchema.index({ createdAt: -1 });

// Append-only by design: no API or service may rewrite or erase audit history.
// Test cleanup uses the native driver, which bypasses Mongoose middleware.
auditLogSchema.pre('save', function preventEdit(next) {
  if (!this.isNew) return next(new Error('Audit logs are immutable'));
  return next();
});

auditLogSchema.pre(
  [
    'updateOne',
    'updateMany',
    'findOneAndUpdate',
    'deleteOne',
    'deleteMany',
    'findOneAndDelete',
    'findOneAndReplace',
    'replaceOne',
    'bulkWrite',
  ],
  function preventQueryEdit() {
    throw new Error('Audit logs are immutable');
  },
);

export const AuditLog = mongoose.model('AuditLog', auditLogSchema);
