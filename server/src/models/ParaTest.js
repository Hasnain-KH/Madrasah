import mongoose from 'mongoose';

const paraTestSchema = new mongoose.Schema(
  {
    paraCompletion: { type: mongoose.Schema.Types.ObjectId, ref: 'ParaCompletion', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    paraNumber: { type: Number, required: true, min: 1, max: 30 },
    examiner: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    scheduledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    examDate: { type: Date, required: true, default: Date.now },
    attemptNumber: { type: Number, required: true, default: 1 },
    totalMarks: { type: Number, min: 1 },
    obtainedMarks: { type: Number, min: 0 },
    mistakes: { type: String, trim: true, maxlength: 1000 },
    performanceRating: { type: Number, min: 1, max: 5 },
    result: { type: String, enum: ['pass', 'fail'] },
    remarks: { type: String, trim: true, maxlength: 1000 },
    nextRecommendation: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ['scheduled', 'completed', 'cancelled'], default: 'scheduled' },
    publishedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

paraTestSchema.index({ student: 1, paraNumber: 1, attemptNumber: 1 });
paraTestSchema.index({ paraCompletion: 1, createdAt: -1 });
paraTestSchema.index({ examiner: 1, status: 1 });
paraTestSchema.index({ status: 1, publishedAt: -1 });

export const ParaTest = mongoose.model('ParaTest', paraTestSchema);
