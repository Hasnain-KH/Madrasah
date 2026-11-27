import mongoose from 'mongoose';

const paraCompletionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    paraNumber: { type: Number, required: true, min: 1, max: 30 },
    completionDate: { type: Date, required: true, default: Date.now },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' },
    classSnapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    className: { type: String, trim: true },
    notes: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: ['pending_exam', 'scheduled', 'passed', 'failed'], default: 'pending_exam' },
    latestTest: { type: mongoose.Schema.Types.ObjectId, ref: 'ParaTest' },
  },
  { timestamps: true, versionKey: false },
);

// A Para is completed once per student; retests are separate ParaTest documents.
paraCompletionSchema.index({ student: 1, paraNumber: 1 }, { unique: true });
paraCompletionSchema.index({ recordedBy: 1, status: 1 });
paraCompletionSchema.index({ status: 1, createdAt: -1 });

export const ParaCompletion = mongoose.model('ParaCompletion', paraCompletionSchema);
