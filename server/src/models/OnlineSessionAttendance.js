import mongoose from 'mongoose';

// Deliberately separate from physical Attendance: joining an online class must
// never mark a student present in the regular attendance register.
const onlineSessionAttendanceSchema = new mongoose.Schema(
  {
    session: { type: mongoose.Schema.Types.ObjectId, ref: 'OnlineSession', required: true },
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    joinedAt: { type: Date },
    leftAt: { type: Date },
    status: { type: String, enum: ['joined', 'left', 'absent'], default: 'joined' },
    source: { type: String, enum: ['join', 'manual'], default: 'join' },
    markedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    notes: { type: String, trim: true, maxlength: 300 },
  },
  { timestamps: true, versionKey: false },
);

onlineSessionAttendanceSchema.index(
  { session: 1, student: 1 },
  { unique: true },
);
onlineSessionAttendanceSchema.index({ session: 1, status: 1 });

export const OnlineSessionAttendance = mongoose.model(
  'OnlineSessionAttendance',
  onlineSessionAttendanceSchema,
);
