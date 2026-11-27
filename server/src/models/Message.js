import mongoose from 'mongoose';

const reportSchema = new mongoose.Schema(
  {
    reportedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    status: { type: String, enum: ['open', 'reviewed', 'dismissed'], default: 'open' },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const messageSchema = new mongoose.Schema(
  {
    conversation: { type: mongoose.Schema.Types.ObjectId, ref: 'Conversation', required: true },
    sender: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    senderRole: { type: String, enum: ['parent', 'teacher'], required: true },
    body: { type: String, required: true, trim: true, minlength: 1, maxlength: 2000 },
    isRead: { type: Boolean, default: false },
    readAt: { type: Date },
    reports: { type: [reportSchema], default: [] },
  },
  { timestamps: true, versionKey: false },
);

messageSchema.index({ conversation: 1, createdAt: 1 });
messageSchema.index({ sender: 1, createdAt: -1 });
messageSchema.index({ 'reports.status': 1 });

export const Message = mongoose.model('Message', messageSchema);
