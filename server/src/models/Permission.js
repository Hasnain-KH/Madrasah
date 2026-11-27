import mongoose from 'mongoose';

const permissionSchema = new mongoose.Schema(
  {
    student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student', required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'Teacher', required: true },
    classSnapshot: { type: mongoose.Schema.Types.ObjectId, ref: 'Class' },
    className: { type: String, trim: true },
    dateTime: { type: Date, required: true, default: Date.now },
    reasonType: {
      type: String,
      required: true,
      enum: ['going_home_early', 'temporary_leave', 'leaving_classroom', 'other'],
    },
    customReason: { type: String, trim: true, maxlength: 200 },
    reason: { type: String, required: true, trim: true, maxlength: 500 },
    expectedReturnTime: { type: Date },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    adminRemarks: { type: String, trim: true, maxlength: 500 },
    reviewedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    reviewedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

permissionSchema.index({ status: 1, createdAt: -1 });
permissionSchema.index({ student: 1, createdAt: -1 });
permissionSchema.index({ requestedBy: 1, status: 1 });

export const Permission = mongoose.model('Permission', permissionSchema);
