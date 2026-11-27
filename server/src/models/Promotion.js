import mongoose from 'mongoose';

const promotionSchema = new mongoose.Schema(
  {
    academicYear: { type: String, required: true, trim: true, maxlength: 20 },
    fromClass: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    toClass: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    decision: {
      type: String,
      required: true,
      enum: ['promote', 'repeat', 'graduate', 'inactive'],
    },
    status: { type: String, enum: ['planned', 'completed', 'cancelled'], default: 'planned' },
    reason: { type: String, trim: true, maxlength: 500 },
    previousStatus: { type: String, trim: true, maxlength: 40 },
    newStatus: { type: String, trim: true, maxlength: 40 },
    batchId: { type: String, trim: true, maxlength: 60 },
    performedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    performedAt: { type: Date, default: Date.now },
    snapshot: { type: mongoose.Schema.Types.Mixed },
  },
  { timestamps: true, versionKey: false },
);

// A student can be promoted only once in an academic year. The unique index is
// a second line of defence behind the controller's duplicate check.
promotionSchema.index(
  { student: 1, academicYear: 1 },
  { unique: true, partialFilterExpression: { status: 'completed' } },
);
promotionSchema.index({ batchId: 1 });
promotionSchema.index({ academicYear: 1, decision: 1 });

export const Promotion = mongoose.model('Promotion', promotionSchema);
