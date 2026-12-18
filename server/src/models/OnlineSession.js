import mongoose from 'mongoose';

const announcementSchema = new mongoose.Schema(
  {
    message: { type: String, required: true, trim: true, maxlength: 1000 },
    sharedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const materialSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 160 },
    description: { type: String, trim: true, maxlength: 1000 },
    url: { type: String, trim: true, maxlength: 500 },
    sharedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
  },
  { _id: true },
);

const historySchema = new mongoose.Schema(
  {
    action: { type: String, required: true, maxlength: 80 },
    actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    at: { type: Date, default: Date.now },
    details: { type: mongoose.Schema.Types.Mixed },
  },
  { _id: true },
);

const onlineSessionSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000 },
    subject: { type: String, trim: true, maxlength: 120 },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    academicYear: { type: String, trim: true, maxlength: 20 },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    durationMinutes: { type: Number, min: 15, max: 480 },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'completed', 'cancelled'],
      default: 'scheduled',
    },
    // Random, non-predictable room id. It is only returned with a signed join token.
    roomName: { type: String, required: true, unique: true, trim: true, maxlength: 100 },
    provider: { type: String, enum: ['jaas', 'jitsi', 'unconfigured'], default: 'unconfigured' },
    recordingEnabled: { type: Boolean, default: false },
    participants: { type: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Student' }], default: [] },
    announcements: { type: [announcementSchema], default: [] },
    materials: { type: [materialSchema], default: [] },
    cancelledAt: { type: Date },
    cancelledBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    history: { type: [historySchema], default: [] },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

onlineSessionSchema.index({ class: 1, startsAt: 1 });
onlineSessionSchema.index({ teacher: 1, startsAt: 1 });
onlineSessionSchema.index({ status: 1, startsAt: 1 });
onlineSessionSchema.index({ participants: 1, startsAt: 1 });

export const OnlineSession = mongoose.model('OnlineSession', onlineSessionSchema);
