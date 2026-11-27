import mongoose from 'mongoose';

const teacherSchema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', unique: true, sparse: true },
    employeeId: { type: String, required: true, unique: true, trim: true, maxlength: 50 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    phone: { type: String, trim: true, maxlength: 20 },
    email: { type: String, lowercase: true, trim: true },
    specialization: { type: String, trim: true, maxlength: 120 },
    qualifications: { type: String, trim: true, maxlength: 300 },
    joiningDate: { type: Date, default: Date.now },
    address: { type: String, trim: true, maxlength: 300 },
    subjects: [{ type: String, trim: true }],
    isExaminer: { type: Boolean, default: false },
    photoUrl: { type: String, trim: true },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

teacherSchema.index({ isActive: 1, name: 1 });
teacherSchema.index({ isExaminer: 1, isActive: 1 });

export const Teacher = mongoose.model('Teacher', teacherSchema);
