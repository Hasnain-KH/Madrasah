import mongoose from 'mongoose';

const historySchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      enum: ['submitted', 'needs_info', 'approved', 'rejected', 'completed'],
    },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    actorRole: { type: String },
    remarks: { type: String, trim: true, maxlength: 500 },
    at: { type: Date, default: Date.now },
  },
  { _id: true, timestamps: false },
);

const approvalRequestSchema = new mongoose.Schema(
  {
    type: {
      type: String,
      required: true,
      enum: [
        'leave',
        'attendance_correction',
        'sabaq_correction',
        'permission',
        'certificate_approval',
        'other',
      ],
    },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    priority: {
      type: String,
      enum: ['low', 'normal', 'high', 'urgent'],
      default: 'normal',
    },
    dueDate: { type: Date },
    status: {
      type: String,
      enum: ['pending', 'needs_info', 'approved', 'rejected', 'completed'],
      default: 'pending',
    },
    // Links to existing workflows instead of duplicating their records.
    sourceModel: { type: String, trim: true, maxlength: 80 },
    sourceId: { type: mongoose.Schema.Types.ObjectId },
    evidence: { type: mongoose.Schema.Types.Mixed },
    remarks: { type: String, trim: true, maxlength: 500 },
    decisionHistory: { type: [historySchema], default: [] },
    resolvedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    resolvedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

approvalRequestSchema.index({ status: 1, createdAt: -1 });
approvalRequestSchema.index({ type: 1, status: 1 });
approvalRequestSchema.index({ student: 1, createdAt: -1 });
approvalRequestSchema.index({ requestedBy: 1, createdAt: -1 });

export const ApprovalRequest = mongoose.model('ApprovalRequest', approvalRequestSchema);
