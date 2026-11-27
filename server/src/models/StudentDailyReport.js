import mongoose from 'mongoose';

const dailyReportSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    date: { type: Date, required: true },
    classSnapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    className: { type: String, trim: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    surahName: { type: String, trim: true, maxlength: 120 },
    previousLesson: { type: String, trim: true, maxlength: 500 },
    newLesson: { type: String, trim: true, maxlength: 500 },
    memorizationProgress: { type: String, trim: true, maxlength: 500 },
    revision: { type: String, trim: true, maxlength: 500 },
    mistakes: { type: Number, min: 0, default: 0 },
    performanceRating: { type: Number, min: 1, max: 5, default: 3 },
    remarks: { type: String, trim: true, maxlength: 1000 },
    nextLessonTarget: { type: String, trim: true, maxlength: 500 },
    status: {
      type: String,
      enum: ['draft', 'submitted', 'correction_requested', 'reviewed'],
      default: 'submitted',
    },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    correctionNote: { type: String, trim: true, maxlength: 500 },
  },
  { timestamps: true, versionKey: false },
);

dailyReportSchema.index({ student: 1, date: -1 });
dailyReportSchema.index({ teacher: 1, status: 1, createdAt: -1 });
dailyReportSchema.index({ status: 1, createdAt: -1 });

export const StudentDailyReport = mongoose.model('StudentDailyReport', dailyReportSchema);
