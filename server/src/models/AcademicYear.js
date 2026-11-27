import mongoose from 'mongoose';

const academicYearSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, unique: true, trim: true, maxlength: 20 },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    isCurrent: { type: Boolean, default: false },
    isClosed: { type: Boolean, default: false },
    notes: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

academicYearSchema.index({ isCurrent: 1 });
academicYearSchema.index({ startDate: 1, endDate: 1 });

export const AcademicYear = mongoose.model('AcademicYear', academicYearSchema);
