import mongoose from 'mongoose';

// Shared notification shape; two collections keep parent-facing items isolated.
function notificationSchemaFactory() {
  return new mongoose.Schema(
    {
      recipient: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
      recipientRole: { type: String, enum: ['admin', 'teacher', 'parent'], required: true },
      type: {
        type: String,
        required: true,
        enum: [
          'daily_report_submitted',
          'permission_requested',
          'permission_decided',
          'para_test_scheduled',
          'para_test_published',
          'student_assigned',
          'system',
          'absence_warning',
          'attendance_missing',
          'approval_submitted',
          'approval_reviewed',
          'promotion_completed',
          'calendar_event',
          'new_message',
          'message_reported',
          'certificate_issued',
          'backup_failed',
          'online_session_scheduled',
          'online_session_started',
          'online_session_cancelled',
        ],
      },
      title: { type: String, required: true, trim: true, maxlength: 200 },
      message: { type: String, required: true, trim: true, maxlength: 1000 },
      student: { type: mongoose.Schema.Types.ObjectId, ref: 'Student' },
      relatedId: { type: mongoose.Schema.Types.ObjectId },
      relatedModel: { type: String },
      eventKey: { type:String, select:false },
      link: { type: String, trim: true, maxlength: 300 },
      isRead: { type: Boolean, default: false },
      readAt: { type: Date },
      // Delivery status for future email/SMS adapters. In-app is always 'in_app'.
      delivery: {
        channel: { type: String, default: 'in_app' },
        status: { type: String, enum: ['delivered', 'pending', 'failed'], default: 'delivered' },
        provider: { type: String, default: null },
      },
    },
    { timestamps: true, versionKey: false },
  );
}

const notificationSchema = notificationSchemaFactory();
notificationSchema.index({ eventKey:1, recipient:1 }, {unique:true, partialFilterExpression:{eventKey:{$type:'string'}}});
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ student: 1, relatedId: 1 });
export const Notification = mongoose.model('Notification', notificationSchema);

const parentNotificationSchema = notificationSchemaFactory();
parentNotificationSchema.index({ eventKey:1, recipient:1 }, {unique:true, partialFilterExpression:{eventKey:{$type:'string'}}});
parentNotificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
parentNotificationSchema.index({ student: 1, relatedId: 1 });
export const ParentNotification = mongoose.model('ParentNotification', parentNotificationSchema);
