import mongoose from 'mongoose';

// Stores operational metadata only. Never store credentials, URLs, paths or
// provider response bodies here — they can leak through list/export endpoints.
const backupRecordSchema = new mongoose.Schema(
  {
    provider: { type: String, enum: ['none', 'webhook'], default: 'none' },
    operation: { type: String, enum: ['backup', 'verify', 'restore'], default: 'backup' },
    status: { type: String, enum: ['failed', 'succeeded', 'verified'], default: 'failed' },
    triggeredBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    startedAt: { type: Date, default: Date.now },
    finishedAt: { type: Date },
    sizeBytes: { type: Number, min: 0 },
    checksum: { type: String, trim: true, maxlength: 200 },
    errorMessage: { type: String, trim: true, maxlength: 500 },
    verification: {
      verifiedAt: { type: Date },
      verifiedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      result: { type: Boolean },
      detail: { type: String, trim: true, maxlength: 500 },
    },
    restore: {
      attemptedAt: { type: Date },
      attemptedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
      authorized: { type: Boolean, default: false },
      result: { type: Boolean },
      detail: { type: String, trim: true, maxlength: 500 },
    },
  },
  { timestamps: true, versionKey: false },
);

backupRecordSchema.index({ createdAt: -1 });
backupRecordSchema.index({ status: 1 });
backupRecordSchema.index({ triggeredBy: 1, createdAt: -1 });

export const BackupRecord = mongoose.model('BackupRecord', backupRecordSchema);
