import mongoose from 'mongoose';

const conversationSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    parent: { type: mongoose.Schema.Types.ObjectId, ref: 'Parent', required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    status: { type: String, enum: ['open', 'blocked', 'closed'], default: 'open' },
    blockedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    blockedAt: { type: Date },
    blockReason: { type: String, trim: true, maxlength: 500 },
    lastMessageAt: { type: Date },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

conversationSchema.index(
  { student: 1, parent: 1, teacher: 1 },
  { unique: true },
);
conversationSchema.index({ parent: 1, status: 1, lastMessageAt: -1 });
conversationSchema.index({ teacher: 1, status: 1, lastMessageAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
