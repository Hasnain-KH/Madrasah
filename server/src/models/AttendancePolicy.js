import mongoose from 'mongoose';

const attendancePolicySchema = new mongoose.Schema(
  {
    // "global" or "class:<id>" — a stable unique key keeps per-class overrides safe.
    scopeKey: { type: String, required: true, unique: true, trim: true, maxlength: 80 },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    absenceThreshold: { type: Number, required: true, min: 1, max: 60, default: 3 },
    windowDays: { type: Number, required: true, min: 1, max: 365, default: 30 },
    notifyParents: { type: Boolean, default: true },
    notifyAdmins: { type: Boolean, default: true },
    trackSubmission: { type: Boolean, default: true },
    updatedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

attendancePolicySchema.index({ class: 1 });

export const AttendancePolicy = mongoose.model('AttendancePolicy', attendancePolicySchema);
