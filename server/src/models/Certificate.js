import mongoose from 'mongoose';

const certificateSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    type: {
      type: String,
      required: true,
      enum: [
        'hifz_completion',
        'nazra_completion',
        'para_completion',
        'examination_achievement',
        'general_achievement',
        'custom',
      ],
    },
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, required: true, trim: true, maxlength: 2000 },
    certificateNumber: { type: String, required: true, unique: true, trim: true, maxlength: 60 },
    issueDate: { type: Date, required: true, default: Date.now },
    academicYear: { type: String, trim: true, maxlength: 20 },
    classSnapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    className: { type: String, trim: true, maxlength: 100 },
    issuedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    signatoryName: { type: String, required: true, trim: true, maxlength: 120 },
    signatoryTitle: { type: String, required: true, trim: true, maxlength: 120 },
    // Hifz/nazra certificates require an approved, admin-issued approval record.
    approvalRequest: { type: mongoose.Schema.Types.ObjectId, ref: 'ApprovalRequest' },
    evidence: { type: mongoose.Schema.Types.Mixed },
    status: { type: String, enum: ['issued', 'revoked'], default: 'issued' },
    revokedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    revokedAt: { type: Date },
    revokeReason: { type: String, trim: true, maxlength: 500 },
    printCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false },
);

certificateSchema.index({ student: 1, issueDate: -1 });
certificateSchema.index({ type: 1, status: 1 });

export const Certificate = mongoose.model('Certificate', certificateSchema);
