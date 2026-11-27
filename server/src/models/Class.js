import mongoose from 'mongoose';

const classSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    description: { type: String, trim: true, maxlength: 500 },
    category: { type: String, required: true, trim: true, maxlength: 80 },
    academicYear: { type: String, trim: true, maxlength: 20 },
    teachers: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Teacher' }],
    capacity: { type: Number, min: 1 },
    startDate: { type: Date },
    endDate: { type: Date },
    isActive: { type: Boolean, default: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true, versionKey: false },
);

// Class names are configurable; uniqueness is scoped to academic year.
classSchema.index({ name: 1, academicYear: 1 }, { unique: true, partialFilterExpression: { isActive: true } });
classSchema.index({ teachers: 1, isActive: 1 });
classSchema.index({ category: 1, isActive: 1 });

export const Class = mongoose.model('Class', classSchema);
