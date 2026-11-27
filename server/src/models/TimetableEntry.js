import mongoose from 'mongoose';

const timePattern = /^([01]\d|2[0-3]):[0-5]\d$/;

const timetableEntrySchema = new mongoose.Schema(
  {
    class: { type: mongoose.Schema.Types.ObjectId, ref: 'Class', required: true },
    teacher: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    subject: { type: String, required: true, trim: true, maxlength: 120 },
    dayOfWeek: { type: Number, required: true, min: 0, max: 6 },
    period: { type: Number, required: true, min: 1, max: 12 },
    startTime: { type: String, required: true, match: timePattern },
    endTime: { type: String, required: true, match: timePattern },
    academicYear: { type: String, trim: true, maxlength: 20 },
    room: { type: String, trim: true, maxlength: 60 },
    notes: { type: String, trim: true, maxlength: 500 },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

timetableEntrySchema.index({ class: 1, dayOfWeek: 1, period: 1, isActive: 1 });
timetableEntrySchema.index({ teacher: 1, dayOfWeek: 1, startTime: 1, isActive: 1 });
timetableEntrySchema.index({ academicYear: 1, isActive: 1 });

export const TimetableEntry = mongoose.model('TimetableEntry', timetableEntrySchema);
