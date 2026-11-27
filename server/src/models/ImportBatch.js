import mongoose from 'mongoose';

const importBatchSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ['students', 'teachers', 'parents'], required: true },
    fileName: { type: String, required: true, trim: true, maxlength: 200 },
    uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    status: {
      type: String,
      enum: ['pending', 'committed', 'cancelled', 'expired'],
      default: 'pending',
    },
    rows: { type: [mongoose.Schema.Types.Mixed], default: [] },
    // "errors" is a reserved Mongoose pathname; use "issues" for row errors.
    issues: { type: [mongoose.Schema.Types.Mixed], default: [] },
    summary: { type: mongoose.Schema.Types.Mixed, default: {} },
    expiresAt: { type: Date, required: true },
    committedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

importBatchSchema.index({ uploadedBy: 1, createdAt: -1 });
importBatchSchema.index({ status: 1, expiresAt: 1 });

export const ImportBatch = mongoose.model('ImportBatch', importBatchSchema);
