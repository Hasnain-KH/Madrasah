import mongoose from 'mongoose';

const calendarEventSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, maxlength: 200 },
    description: { type: String, trim: true, maxlength: 2000 },
    type: {
      type: String,
      required: true,
      enum: ['holiday', 'examination', 'madrasa_event', 'academic_activity'],
    },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    allDay: { type: Boolean, default: true },
    audience: {
      type: [{ type: String, enum: ['admin', 'teacher', 'parent'] }],
      default: ['admin', 'teacher', 'parent'],
    },
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    academicYear: { type: String, trim: true, maxlength: 20 },
    status: { type: String, enum: ['scheduled', 'cancelled'], default: 'scheduled' },
    cancellationReason: { type: String, trim: true, maxlength: 500 },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

calendarEventSchema.index({ startDate: 1, endDate: 1 });
calendarEventSchema.index({ type: 1, status: 1, startDate: 1 });
calendarEventSchema.index({ audience: 1, startDate: 1 });
calendarEventSchema.index({ class: 1, startDate: 1 });

export const CalendarEvent = mongoose.model('CalendarEvent', calendarEventSchema);
