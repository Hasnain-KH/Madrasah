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
    time: String,
    // Private until publication. Never selected by student reports or populates.
    draft: { type: mongoose.Schema.Types.Mixed, select: false },
    revision: { type: Number, default: 0 },
    submissionId: { type: String, select: false },
    counts: { type: Map, of: Number },
    quickRemarks: { type: [String], default: undefined },
    durationMs: Number,
    weakPortions: {
      type: [
        new mongoose.Schema(
          {
            surah: String,
            from: Number,
            to: Number,
            page: String,
            category: String,
            instruction: String,
          },
          { _id: false },
        ),
      ],
      default: undefined,
    },
    retestReason: String,
    suggestedDate: Date,
    // Only new scheduled attempts carry these keys. No rewrite of legacy rows.
    openFor: { type: mongoose.Schema.Types.ObjectId, select: false },
    slot: { type: String, select: false },
    studentSlot: { type: String, select: false },
    className: { type: String, trim: true },
  },
  { timestamps: true, versionKey: false },
);

paraTestSchema.index({ student: 1, paraNumber: 1, attemptNumber: 1 });
paraTestSchema.index({ paraCompletion: 1, createdAt: -1 });
paraTestSchema.index({ examiner: 1, status: 1 });
paraTestSchema.index({ status: 1, publishedAt: -1 });
paraTestSchema.index({ openFor: 1 }, { unique: true, sparse: true });
paraTestSchema.index({ slot: 1 }, { unique: true, sparse: true });
paraTestSchema.index({ studentSlot: 1 }, { unique: true, sparse: true });
paraTestSchema.index({ examiner: 1, status: 1, examDate: 1 });

export const ParaTest = mongoose.model('ParaTest', paraTestSchema);
