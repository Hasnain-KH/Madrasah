import mongoose from 'mongoose';

const attendanceSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    date: { type: Date, required: true },
    // Snapshots preserve historical accuracy after transfers / class changes.
    classSnapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    className: { type: String, trim: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    status: {
      type: String,
      required: true,
      enum: ['present', 'absent', 'late', 'leave', 'half_day'],
    },
    remarks: { type: String, trim: true, maxlength: 300 },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

// One attendance record per student per calendar date.
attendanceSchema.index(
  { student: 1, date: 1 },
  { unique: true, partialFilterExpression: { date: { $exists: true } } },
);
attendanceSchema.index({ date: 1, classSnapshot: 1 });
attendanceSchema.index({ teacher: 1, date: 1 });
attendanceSchema.index({ status: 1, date: 1 });

export const Attendance = mongoose.model('Attendance', attendanceSchema);
