import mongoose from 'mongoose';

const studentSchema = new mongoose.Schema(
  {
    admissionNumber: { type: String, required: true, unique: true, trim: true, maxlength: 50 },
    firstName: { type: String, required: true, trim: true, maxlength: 80 },
    lastName: { type: String, required: true, trim: true, maxlength: 80 },
    fatherName: { type: String, required: true, trim: true, maxlength: 120 },
    dateOfBirth: { type: Date },
    gender: { type: String, enum: ['male', 'female', 'other'], default: 'male' },
    contactNumber: { type: String, trim: true, maxlength: 20 },
    guardianName: { type: String, trim: true, maxlength: 120 },
    guardianPhone: { type: String, trim: true, maxlength: 20 },
    address: { type: String, trim: true, maxlength: 400 },
    admissionDate: { type: Date, default: Date.now },
    assignedTeacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    currentClass: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    educationalLevel: { type: String, trim: true, maxlength: 80 },
    photoUrl: { type: String, trim: true, maxlength: 500 },
    enrollmentStatus: {
      type: String,
      enum: ['active', 'inactive', 'graduated', 'transferred'],
      default: 'active',
    },
    notes: { type: String, trim: true, maxlength: 1000 },
    // Append-only academic trail. Promotion never deletes historical class records.
    classHistory: {
      type: [
        new mongoose.Schema(
          {
            class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
            className: { type: String, trim: true },
            academicYear: { type: String, trim: true },
            decision: {
              type: String,
              enum: ['admission', 'promote', 'repeat', 'graduate', 'inactive', 'transfer'],
              default: 'admission',
            },
            fromDate: { type: Date, default: Date.now },
            toDate: { type: Date },
            recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
          },
          { _id: true },
        ),
      ],
      default: [],
    },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

studentSchema.virtual('fullName').get(function fullName() {
  return `${this.firstName} ${this.lastName}`.trim();
});
studentSchema.set('toJSON', { virtuals: true });
studentSchema.set('toObject', { virtuals: true });

studentSchema.index({ assignedTeacher: 1, isActive: 1 });
studentSchema.index({ currentClass: 1, isActive: 1 });
studentSchema.index({ enrollmentStatus: 1, isActive: 1 });
studentSchema.index({ firstName: 'text', lastName: 'text', fatherName: 'text', admissionNumber: 'text' });

export const Student = mongoose.model('Student', studentSchema);
