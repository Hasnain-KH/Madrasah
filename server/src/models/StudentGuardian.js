import mongoose from 'mongoose';

const studentGuardianSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Parent', required: true },
    relation: { type: String, trim: true, maxlength: 60 },
    isPrimary: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

studentGuardianSchema.index({ student: 1, parent: 1 }, { unique: true });
studentGuardianSchema.index({ parent: 1, isActive: 1 });

export const StudentGuardian = mongoose.model('StudentGuardian', studentGuardianSchema);
