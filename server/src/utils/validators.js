import { z } from 'zod';
import { isStrongPassword } from './passwordPolicy.js';

const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, 'Invalid identifier');
const optionalObjectId = objectId.optional();
const phone = z.string().trim().min(5).max(20).optional().or(z.literal(''));
const dateString = z.string().refine((value) => !Number.isNaN(new Date(value).getTime()), 'Invalid date');

// Zod 4 applies defaults even inside optional fields. PATCH schemas must never
// insert creation defaults for omitted permissions, participants or settings.
export function patchFields(schema) {
  return z.object(Object.fromEntries(Object.entries(schema.shape).map(([key, field]) => [
    key, (field instanceof z.ZodDefault ? field.removeDefault() : field).optional(),
  ])));
}

export const passwordSchema = z
  .string()
  .refine(isStrongPassword, 'Password must be at least 12 characters with upper/lowercase letters, a number, and a symbol; common passwords are not allowed');

export const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email('Valid email required'),
  password: z.string().min(1, 'Password required'),
});

export const createUserSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email('Valid email required'),
  password: passwordSchema,
  role: z.enum(['admin', 'teacher', 'parent']),
  isActive: z.boolean().optional().default(true),
});

export const updateUserSchema = createUserSchema
  .partial()
  .omit({ password: true })
  .extend({ isActive: z.boolean().optional() });

export const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: passwordSchema,
});

export const resetPasswordSchema = z.object({
  password: passwordSchema,
});

export const teacherSchema = z.object({
  userId: optionalObjectId,
  name: z.string().trim().min(2).max(120).optional(),
  employeeId: z.string().trim().min(1).max(50),
  phone,
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  specialization: z.string().trim().max(120).optional().or(z.literal('')),
  qualifications: z.string().trim().max(300).optional().or(z.literal('')),
  joiningDate: dateString.optional(),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  subjects: z.array(z.string().trim().min(1)).optional(),
  isExaminer: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const studentSchema = z.object({
  admissionNumber: z.string().trim().min(1).max(50),
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  fatherName: z.string().trim().min(1).max(120),
  dateOfBirth: dateString.optional().nullable(),
  gender: z.enum(['male', 'female', 'other']).optional().default('male'),
  contactNumber: phone,
  guardianName: z.string().trim().max(120).optional().or(z.literal('')),
  guardianPhone: phone,
  address: z.string().trim().max(400).optional().or(z.literal('')),
  admissionDate: dateString.optional(),
  assignedTeacher: optionalObjectId.nullable(),
  currentClass: optionalObjectId.nullable(),
  educationalLevel: z.string().trim().max(80).optional().or(z.literal('')),
  // Remote URLs are intentionally not accepted here. Existing photoUrl values
  // are preserved in storage, but new photos must go through /api/media.
  enrollmentStatus: z.enum(['active', 'inactive', 'graduated', 'transferred']).optional().default('active'),
  notes: z.string().trim().max(1000).optional().or(z.literal('')),
});

export const classSchema = z.object({
  name: z.string().trim().min(1).max(100),
  description: z.string().trim().max(500).optional().or(z.literal('')),
  category: z.string().trim().min(1).max(80),
  academicYear: z
    .string()
    .trim()
    .regex(/^\d{4}(\/\d{2,4})?$/, 'Use YYYY or YYYY/YYYY')
    .optional(),
  teachers: z.array(objectId).optional(),
  capacity: z.number().int().positive().optional(),
  startDate: dateString.optional(),
  endDate: dateString.optional(),
  isActive: z.boolean().optional().default(true),
});

export const attendanceSchema = z.object({
  student: objectId,
  date: dateString.optional(),
  classId: optionalObjectId,
  teacher: optionalObjectId,
  status: z.enum(['present', 'absent', 'late', 'leave', 'half_day']),
  remarks: z.string().trim().max(300).optional().or(z.literal('')),
});

export const bulkAttendanceSchema = z.object({
  date: dateString.optional(),
  classId: optionalObjectId,
  teacher: optionalObjectId,
  entries: z
    .array(
      z.object({
        student: objectId,
        status: z.enum(['present', 'absent', 'late', 'leave', 'half_day']),
        remarks: z.string().trim().max(300).optional().or(z.literal('')),
      }),
    )
    .min(1),
});

export const dailyReportSchema = z.object({
  student: objectId,
  date: dateString.optional(),
  classId: optionalObjectId,
  teacher: optionalObjectId,
  subject: z.string().trim().min(1).max(120),
  surahName: z.string().trim().max(120).optional().or(z.literal('')),
  previousLesson: z.string().trim().max(500).optional().or(z.literal('')),
  newLesson: z.string().trim().max(500).optional().or(z.literal('')),
  memorizationProgress: z.string().trim().max(500).optional().or(z.literal('')),
  revision: z.string().trim().max(500).optional().or(z.literal('')),
  mistakes: z.number().int().min(0).optional().default(0),
  performanceRating: z.number().int().min(1).max(5).optional().default(3),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  nextLessonTarget: z.string().trim().max(500).optional().or(z.literal('')),
  status: z.enum(['draft', 'submitted']).optional().default('submitted'),
});

export const permissionSchema = z.object({
  student: objectId,
  requestedBy: optionalObjectId,
  reasonType: z.enum(['going_home_early', 'temporary_leave', 'leaving_classroom', 'other']),
  customReason: z.string().trim().max(200).optional().or(z.literal('')),
  reason: z.string().trim().min(1).max(500),
  dateTime: dateString.optional(),
  expectedReturnTime: dateString.optional().nullable(),
});

export const permissionDecisionSchema = z.object({
  status: z.enum(['approved', 'rejected']),
  adminRemarks: z.string().trim().max(500).optional().or(z.literal('')),
});

export const paraCompletionSchema = z.object({
  student: objectId,
  paraNumber: z.number().int().min(1).max(30),
  completionDate: dateString.optional(),
  classId: optionalObjectId,
  recordedBy: optionalObjectId,
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const scheduleTestSchema = z.object({
  examiner: objectId,
  examDate: dateString.optional(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
  notes: z.string().trim().max(500).optional().or(z.literal('')),
});

export const bulkExamSchema = scheduleTestSchema.extend({
  ids: z.array(objectId).min(1).max(50),
  examDate: dateString,
  preview: z.boolean().default(true),
  interval: z.number().int().min(1).max(180).optional(),
});
export const changeExamSchema = z.object({
  revision: z.number().int().nonnegative(),
  action: z.enum(['cancel', 'move']),
  examDate: dateString.optional(),
  time: scheduleTestSchema.shape.time,
});
const count = z.number().int().min(0).max(9999);
const categories = ['hifz', 'tajweed', 'talaffuz', 'luqma', 'hesitation'];
const portion = z.object({
  surah: z.string().trim().max(80).optional(),
  from: z.number().int().min(1).max(9999).optional(),
  to: z.number().int().min(1).max(9999).optional(),
  page: z.string().trim().max(100).optional(),
  category: z.enum(categories).optional(),
  instruction: z.string().trim().max(300).optional(),
}).strict();
const details = {
  counts: z.object(Object.fromEntries(categories.map(key => [key, count]))).strict().optional(),
  durationMs: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
  quickRemarks: z.array(z.enum(['excellent','veryGood','good','review','tajweed','talaffuz','fluency','hesitation','weak','repeat','prepare'])).max(11).optional(),
  retestReason: z.string().trim().max(300).optional(),
  suggestedDate: dateString.optional(),
  revision: z.number().int().nonnegative().optional(),
};
const resultFields = z.object({
  ...details,
  totalMarks: z.number().min(1).max(1000),
  obtainedMarks: z.number().min(0),
  mistakes: z.string().trim().max(1000).optional().or(z.literal('')),
  performanceRating: z.number().int().min(1).max(5).optional().default(3),
  result: z.enum(['pass', 'fail']),
  remarks: z.string().trim().max(1000).optional().or(z.literal('')),
  nextRecommendation: z.string().trim().max(500).optional().or(z.literal('')),
});
export const draftSchema = patchFields(resultFields).extend({
  totalMarks: z.number().min(0).max(1000).optional(),
  startedAt: z.number().int().nonnegative().optional(),
  weakPortions: z.array(portion).max(12).optional(),
}).strict();
export const saveDraftSchema = z.object({
  revision: z.number().int().nonnegative(),
  data: draftSchema.nullable(),
}).strict();
export const testResultSchema = resultFields.extend({
  submissionId: z.string().uuid().optional(),
  weakPortions: z.array(portion.refine(p => (!p.to || (p.from && p.to >= p.from))
    && (!p.from || p.surah || p.page)
    && Boolean(p.surah || p.page || p.instruction || p.category))).max(12).optional(),
}).refine(data => !data.suggestedDate || data.result === 'fail')
  .refine((data) => data.obtainedMarks <= data.totalMarks, {
  message: 'Obtained marks cannot exceed total marks',
  path: ['obtainedMarks'],
});

export const createTeacherSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email('Valid email required'),
  password: passwordSchema,
  employeeId: z.string().trim().min(1).max(50),
  phone,
  specialization: z.string().trim().max(120).optional().or(z.literal('')),
  qualifications: z.string().trim().max(300).optional().or(z.literal('')),
  joiningDate: dateString.optional(),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  subjects: z.array(z.string().trim().min(1)).optional(),
  isExaminer: z.boolean().optional().default(false),
  isActive: z.boolean().optional().default(true),
});

export const createParentSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().toLowerCase().email('Valid email required'),
  password: passwordSchema,
  phone,
  relation: z.string().trim().max(60).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  occupation: z.string().trim().max(120).optional().or(z.literal('')),
  isActive: z.boolean().optional().default(true),
});

export const parentSchema = z.object({
  userId: optionalObjectId,
  name: z.string().trim().min(2).max(120),
  phone: phone,
  email: z.string().trim().toLowerCase().email().optional().or(z.literal('')),
  relation: z.string().trim().max(60).optional().or(z.literal('')),
  address: z.string().trim().max(300).optional().or(z.literal('')),
  occupation: z.string().trim().max(120).optional().or(z.literal('')),
  isActive: z.boolean().optional().default(true),
});

export const linkStudentSchema = z.object({
  student: objectId,
  relation: z.string().trim().max(60).optional().or(z.literal('')),
  isPrimary: z.boolean().optional().default(false),
});

export const transferSchema = z.object({
  classId: objectId,
  assignedTeacher: optionalObjectId,
  note: z.string().trim().max(500).optional().or(z.literal('')),
});

export const addTeachersSchema = z.object({
  teachers: z.array(objectId).min(1),
});

export const enrollStudentsSchema = z.object({
  students: z.array(objectId).min(1),
  assignedTeacher: optionalObjectId,
});

export const idParamSchema = z.object({ id: objectId });
export const parentLinkParamsSchema = z.object({ id: objectId, studentId: objectId });

/* -------------------------------------------------------------------------- */
/* Advanced modules                                                           */
/* -------------------------------------------------------------------------- */

const timeString = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Use HH:mm');
const nonEmptyText = (max) => z.string().trim().min(1).max(max);
const shortText = (max) => z.string().trim().max(max).optional().or(z.literal(''));

export const academicYearSchema = z
  .object({
    label: z.string().trim().regex(/^\d{4}(\/\d{2,4})?$/, 'Use YYYY or YYYY/YYYY'),
    startDate: dateString,
    endDate: dateString,
    isCurrent: z.boolean().optional().default(false),
    isClosed: z.boolean().optional().default(false),
    notes: shortText(500),
  })
  .refine((data) => new Date(data.startDate) < new Date(data.endDate), {
    message: 'End date must be after start date',
    path: ['endDate'],
  });

export const academicYearUpdateSchema = patchFields(academicYearSchema);

const timetableEntryBase = z.object({
  class: objectId,
  teacher: objectId,
  subject: nonEmptyText(120),
  dayOfWeek: z.number().int().min(0).max(6),
  period: z.number().int().min(1).max(12),
  startTime: timeString,
  endTime: timeString,
  academicYear: shortText(20),
  room: shortText(60),
  notes: shortText(500),
  isActive: z.boolean().optional().default(true),
});

export const timetableEntrySchema = timetableEntryBase.refine(
  (data) => data.startTime < data.endTime,
  { message: 'End time must be after start time', path: ['endTime'] },
);
export const timetableEntryUpdateSchema = patchFields(timetableEntryBase);

const attendancePolicyBase = z.object({
  classId: optionalObjectId,
  absenceThreshold: z.number().int().min(1).max(60).optional().default(3),
  windowDays: z.number().int().min(1).max(365).optional().default(30),
  notifyParents: z.boolean().optional().default(true),
  notifyAdmins: z.boolean().optional().default(true),
  trackSubmission: z.boolean().optional().default(true),
});
export const attendancePolicySchema = attendancePolicyBase;
export const attendancePolicyUpdateSchema = patchFields(attendancePolicyBase);

export const approvalRequestSchema = z.object({
  type: z.enum([
    'leave',
    'attendance_correction',
    'sabaq_correction',
    'permission',
    'certificate_approval',
    'other',
  ]),
  student: optionalObjectId,
  classId: optionalObjectId,
  teacher: optionalObjectId,
  title: nonEmptyText(200),
  description: nonEmptyText(2000),
  priority: z.enum(['low', 'normal', 'high', 'urgent']).optional().default('normal'),
  dueDate: dateString.optional(),
  sourceModel: shortText(80),
  sourceId: optionalObjectId,
  evidence: z.record(z.string(), z.unknown()).optional(),
  remarks: shortText(500),
});

export const approvalDecisionSchema = z.object({
  status: z.enum(['approved', 'rejected', 'needs_info', 'completed']),
  remarks: z.string().trim().max(500).optional().or(z.literal('')),
});

const promotionBase = z.object({
  academicYear: z.string().trim().regex(/^\d{4}(\/\d{2,4})?$/, 'Use YYYY or YYYY/YYYY'),
  fromClass: optionalObjectId,
  toClass: optionalObjectId,
  decision: z.enum(['promote', 'repeat', 'graduate', 'inactive']),
  studentIds: z.array(objectId).min(1).max(500),
  reason: shortText(500),
});

export const promotionPreviewSchema = promotionBase;
export const promotionCommitSchema = promotionBase.extend({
  confirm: z.literal('CONFIRM', {
    error: 'Type CONFIRM to promote students',
  }),
});

const calendarEventBase = z.object({
  title: nonEmptyText(200),
  description: shortText(2000),
  type: z.enum(['holiday', 'examination', 'madrasa_event', 'academic_activity']),
  startDate: dateString,
  endDate: dateString,
  allDay: z.boolean().optional().default(true),
  audience: z.array(z.enum(['admin', 'teacher', 'parent'])).min(1).max(3).optional(),
  classId: optionalObjectId,
  academicYear: shortText(20),
  status: z.enum(['scheduled', 'cancelled']).optional().default('scheduled'),
});

export const calendarEventSchema = calendarEventBase.refine(
  (data) => new Date(data.startDate) <= new Date(data.endDate),
  { message: 'End date cannot be before start date', path: ['endDate'] },
);
export const calendarEventUpdateSchema = patchFields(calendarEventBase);

export const conversationStartSchema = z.object({
  student: objectId,
  // Teachers are derived from the authenticated profile; parents must name an
  // assigned teacher. The controller verifies both relationships.
  teacher: optionalObjectId,
  body: nonEmptyText(2000),
});

export const messageSchema = z.object({ body: nonEmptyText(2000) });

export const reportMessageSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const conversationStatusSchema = z.object({
  status: z.enum(['open', 'blocked', 'closed']),
  reason: z.string().trim().max(500).optional().or(z.literal('')),
});

export const certificateSchema = z.object({
  student: objectId,
  type: z.enum([
    'hifz_completion',
    'nazra_completion',
    'para_completion',
    'examination_achievement',
    'general_achievement',
    'custom',
  ]),
  title: nonEmptyText(200),
  description: nonEmptyText(2000),
  issueDate: dateString.optional(),
  academicYear: shortText(20),
  signatoryName: nonEmptyText(120),
  signatoryTitle: nonEmptyText(120),
  approvalRequest: optionalObjectId,
  evidence: z.record(z.string(), z.unknown()).optional(),
});

export const backupReasonSchema = z.object({
  reason: z.string().trim().max(500).optional().or(z.literal('')),
});

export const restoreSchema = z.object({
  confirmation: z.literal('RESTORE', {
    error: 'Type RESTORE to confirm the restore',
  }),
  reason: z.string().trim().min(5).max(500),
});

export const mediaTargetSchema = z.object({
  resourceType: z.enum(['student', 'teacher']),
  resourceId: objectId,
});

export const importFileSchema = z.object({
  type: z.enum(['students', 'teachers', 'parents']),
  fileName: z.string().trim().min(1).max(200),
  contentBase64: z.string().min(1).max(4_000_000),
});

export const importCommitSchema = z.object({
  batchId: objectId,
  confirm: z.literal('IMPORT', {
    error: 'Type IMPORT to confirm the import',
  }),
});

const onlineSessionBase = z.object({
  title: nonEmptyText(200),
  description: shortText(2000),
  subject: shortText(120),
  class: objectId,
  // Teachers are derived from the authenticated profile by the controller.
  teacher: optionalObjectId,
  startsAt: dateString,
  endsAt: dateString,
  academicYear: shortText(20),
  participants: z.array(objectId).max(500).optional().default([]),
});

export const onlineSessionSchema = onlineSessionBase.refine(
  (data) => new Date(data.startsAt) < new Date(data.endsAt),
  { message: 'Session end must be after start', path: ['endsAt'] },
);

export const onlineSessionUpdateSchema = patchFields(onlineSessionBase);

export const onlineSessionRescheduleSchema = z
  .object({
    startsAt: dateString,
    endsAt: dateString,
    reason: z.string().trim().min(3).max(500),
  })
  .refine((data) => new Date(data.startsAt) < new Date(data.endsAt), {
    message: 'Session end must be after start',
    path: ['endsAt'],
  });

export const cancelSessionSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const sessionMessageSchema = z.object({
  message: z.string().trim().min(1).max(1000),
});

export const sessionMaterialSchema = z.object({
  title: nonEmptyText(160),
  description: shortText(1000),
  url: z
    .string()
    .trim()
    .max(500)
    .refine((value) => !value || /^https?:\/\//i.test(value), 'Only http(s) links are allowed')
    .optional()
    .or(z.literal('')),
});

export const sessionJoinSchema = z.object({
  student: optionalObjectId,
});

export const sessionAttendanceSchema = z.object({
  student: objectId,
  status: z.enum(['joined', 'left', 'absent']),
  notes: shortText(300),
});

export const revokeCertificateSchema = z.object({
  reason: z.string().trim().min(3).max(500),
});

export const conversationMessageParamsSchema = z.object({
  id: objectId,
  messageId: objectId,
});

export const messageReportParamsSchema = z.object({
  messageId: objectId,
  reportId: objectId,
});

export const importTemplateParamsSchema = z.object({
  type: z.enum(['students', 'teachers', 'parents']),
});

export const classIdParamSchema = z.object({ classId: objectId });

export const resolveReportSchema = z.object({
  status: z.enum(['reviewed', 'dismissed']),
});

export { objectId };
