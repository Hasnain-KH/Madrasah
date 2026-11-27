import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    password: { type: String, required: true, minlength: 8, select: false },
    role: { type: String, required: true, enum: ['admin', 'teacher', 'parent'] },
    profileRef: { type: mongoose.Schema.Types.ObjectId, refPath: 'profileModel' },
    profileModel: { type: String, enum: ['Teacher', 'Parent'] },
    isActive: { type: Boolean, default: true },
    // Admin-provisioned/temporary passwords force a change at first login.
    mustChangePassword: { type: Boolean, default: false },
    // Incremented on password change/reset/logout so previously issued JWTs stop working.
    tokenVersion: { type: Number, default: 0 },
    lastLogin: { type: Date },
    passwordChangedAt: { type: Date },
  },
  { timestamps: true, versionKey: false },
);

userSchema.pre('save', async function hashPassword(next) {
  if (!this.isModified('password')) return next();
  // New password => new token version; tokens issued before this moment are rejected.
  this.passwordChangedAt = new Date();
  this.password = await bcrypt.hash(this.password, 12);
  next();
});

userSchema.methods.comparePassword = function comparePassword(candidate) {
  return bcrypt.compare(candidate, this.password);
};

userSchema.methods.toJSON = function toJSON() {
  const obj = this.toObject();
  delete obj.password;
  return obj;
};

userSchema.index({ role: 1, isActive: 1 });

export const User = mongoose.model('User', userSchema);
