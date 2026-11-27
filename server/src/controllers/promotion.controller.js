import crypto from 'node:crypto';
import { AcademicYear } from '../models/AcademicYear.js';
import { Class } from '../models/Class.js';
import { Promotion } from '../models/Promotion.js';
import { Student } from '../models/Student.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, conflict, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { accessibleStudentIdsForUser } from '../services/advancedAccess.js';
import { notifyParentsOfStudent } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

async function ensureAcademicYear(body) {
  if (body.isCurrent) {
    await AcademicYear.updateMany({ isCurrent: true }, { $set: { isCurrent: false } });
  }
}

function resolveTarget(decision, fromClass, toClass) {
  if (decision === 'promote') {
    if (!toClass) throw badRequest('A destination class is required for promotion');
    return { currentClass: toClass, enrollmentStatus: 'active', isActive: true, classId: toClass };
  }
  if (decision === 'repeat') {
    if (!fromClass) throw badRequest('The current class is required when a student repeats');
    return { currentClass: fromClass, enrollmentStatus: 'active', isActive: true, classId: fromClass };
  }
  if (decision === 'graduate') {
    return { currentClass: null, enrollmentStatus: 'graduated', isActive: true, classId: null };
  }
  return { currentClass: null, enrollmentStatus: 'inactive', isActive: false, classId: null };
}

async function buildPlan(body) {
  const students = await Student.find({ _id: { $in: body.studentIds } })
    .populate('currentClass', 'name')
    .lean();
  if (students.length !== new Set(body.studentIds.map(String)).size) {
    throw notFound('One or more students were not found');
  }
  if (body.fromClass) {
    const source = await Class.findById(body.fromClass).select('name').lean();
    if (!source) throw notFound('Source class not found');
  }
  if (body.decision === 'promote' || body.decision === 'repeat') {
    const targetId = body.decision === 'promote' ? body.toClass : body.fromClass;
    const target = await Class.findById(targetId).select('name').lean();
    if (!target) throw notFound('Destination class not found');
  }

  const existing = await Promotion.find({
    student: { $in: body.studentIds },
    academicYear: body.academicYear,
    status: 'completed',
  })
    .select('student')
    .lean();
  const promotedIds = new Set(existing.map((item) => String(item.student)));

  const eligible = [];
  const blocked = [];
  for (const student of students) {
    const common = {
      student: {
        _id: student._id,
        name: `${student.firstName} ${student.lastName}`,
        admissionNumber: student.admissionNumber,
        currentClass: student.currentClass?.name || '—',
        enrollmentStatus: student.enrollmentStatus,
      },
    };
    if (promotedIds.has(String(student._id))) {
      blocked.push({ ...common, reason: 'Already promoted in this academic year' });
    } else if (
      body.fromClass &&
      String(student.currentClass?._id || student.currentClass || '') !== String(body.fromClass)
    ) {
      blocked.push({ ...common, reason: 'Student is not in the selected source class' });
    } else if (!['active', 'inactive'].includes(student.enrollmentStatus)) {
      blocked.push({ ...common, reason: 'Student status does not allow promotion' });
    } else {
      eligible.push(common);
    }
  }
  return { eligible, blocked, students };
}

export const listAcademicYears = asyncHandler(async (_req, res) => {
  const years = await AcademicYear.find({}).sort({ startDate: -1 }).lean();
  return sendSuccess(res, years);
});

export const createAcademicYear = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  if (await AcademicYear.exists({ label: req.body.label })) throw conflict('Academic year already exists');
  await ensureAcademicYear(req.body);
  const year = await AcademicYear.create({ ...req.body, createdBy: req.user._id });
  await recordAudit({ req, action: 'ACADEMIC_YEAR_CREATED', resourceType: 'AcademicYear', resourceId: year._id });
  return sendSuccess(res, year, 201);
});

export const updateAcademicYear = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const existing = await AcademicYear.findById(req.params.id);
  if (!existing) throw notFound('Academic year not found');
  if (req.body.isCurrent) await ensureAcademicYear(req.body);
  Object.assign(existing, req.body);
  await existing.save();
  await recordAudit({ req, action: 'ACADEMIC_YEAR_UPDATED', resourceType: 'AcademicYear', resourceId: existing._id });
  return sendSuccess(res, existing);
});

export const previewPromotion = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const plan = await buildPlan(req.body);
  return sendSuccess(res, {
    academicYear: req.body.academicYear,
    decision: req.body.decision,
    fromClass: req.body.fromClass || null,
    toClass: req.body.toClass || null,
    reason: req.body.reason || '',
    eligible: plan.eligible,
    blocked: plan.blocked,
    summary: {
      total: plan.students.length,
      eligible: plan.eligible.length,
      blocked: plan.blocked.length,
    },
  });
});

export const commitPromotion = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const plan = await buildPlan(req.body);
  if (!plan.eligible.length) throw conflict('No students are eligible for this promotion');

  const batchId = crypto.randomUUID();
  const completed = [];
  const classDocs = await Class.find({ _id: { $in: [req.body.fromClass, req.body.toClass].filter(Boolean) } })
    .select('name')
    .lean();
  const className = new Map(classDocs.map((item) => [String(item._id), item.name]));

  // Capture rollback data before each mutation so a failed batch can be
  // compensated without relying on documents that compensation may delete.
  const rollback = [];

  try {
    for (const entry of plan.eligible) {
      const student = await Student.findById(entry.student._id);
      if (!student) throw notFound('Student not found during promotion');
      const target = resolveTarget(req.body.decision, req.body.fromClass, req.body.toClass);
      const previous = {
        class: student.currentClass,
        className: student.currentClass ? className.get(String(student.currentClass)) : '—',
        academicYear: req.body.academicYear,
        decision: req.body.decision,
        fromDate: new Date(),
        recordedBy: req.user._id,
      };
      const lastHistory = student.classHistory?.[student.classHistory.length - 1];
      rollback.push({
        studentId: student._id,
        currentClass: student.currentClass,
        enrollmentStatus: student.enrollmentStatus,
        isActive: student.isActive,
        lastHistoryId: lastHistory?._id || null,
        lastHistoryToDate: lastHistory?.toDate || null,
      });

      student.currentClass = target.currentClass;
      student.enrollmentStatus = target.enrollmentStatus;
      student.isActive = target.isActive;
      const last = student.classHistory?.[student.classHistory.length - 1];
      if (last && !last.toDate) last.toDate = new Date();
      student.classHistory.push({
        class: target.classId,
        className: target.classId ? className.get(String(target.classId)) : '—',
        academicYear: req.body.academicYear,
        decision: req.body.decision,
        fromDate: new Date(),
        recordedBy: req.user._id,
      });
      await student.save();

      const promotion = await Promotion.create({
        academicYear: req.body.academicYear,
        fromClass: previous.class || undefined,
        toClass: target.classId,
        student: student._id,
        decision: req.body.decision,
        status: 'completed',
        reason: req.body.reason,
        previousStatus: entry.student.enrollmentStatus,
        newStatus: target.enrollmentStatus,
        batchId,
        performedBy: req.user._id,
        performedAt: new Date(),
        snapshot: { before: previous, after: { currentClass: target.currentClass, enrollmentStatus: target.enrollmentStatus } },
      });
      completed.push(promotion._id);

      await notifyParentsOfStudent(student._id, {
        type: 'promotion_completed',
        title: 'Academic year update',
        message: `${entry.student.name} was ${req.body.decision === 'promote' ? 'promoted' : req.body.decision === 'repeat' ? 'retained in the same class' : req.body.decision === 'graduate' ? 'marked as graduated' : 'marked inactive'} for ${req.body.academicYear}.`,
        student: student._id,
        relatedId: promotion._id,
        relatedModel: 'Promotion',
        link: '/parent/children',
      });
    }
  } catch (error) {
    // Compensation is limited to this batch. Academic history from previous
    // years is restored, never erased.
    for (const item of rollback.reverse()) {
      await Promotion.deleteMany({ batchId, student: item.studentId });
      await Student.findByIdAndUpdate(item.studentId, {
        $set: {
          currentClass: item.currentClass,
          enrollmentStatus: item.enrollmentStatus,
          isActive: item.isActive,
        },
        $pop: { classHistory: 1 },
      });
      if (item.lastHistoryId && !item.lastHistoryToDate) {
        await Student.updateOne(
          { _id: item.studentId, 'classHistory._id': item.lastHistoryId },
          { $unset: { 'classHistory.$.toDate': 1 } },
        );
      }
    }
    throw error;
  }

  await recordAudit({
    req,
    action: 'STUDENTS_PROMOTED',
    resourceType: 'Promotion',
    details: {
      batchId,
      academicYear: req.body.academicYear,
      decision: req.body.decision,
      count: completed.length,
      blocked: plan.blocked.length,
    },
  });

  return sendSuccess(res, {
    batchId,
    promoted: completed.length,
    blocked: plan.blocked,
    summary: { total: plan.students.length, promoted: completed.length, blocked: plan.blocked.length },
  }, 201);
});

export const listPromotions = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.user.role !== 'admin') {
    filter.student = { $in: await accessibleStudentIdsForUser(req) };
  }
  if (req.query.academicYear) filter.academicYear = String(req.query.academicYear).slice(0, 20);
  if (req.query.decision) filter.decision = String(req.query.decision).slice(0, 40);
  const [items, total] = await Promise.all([
    Promotion.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('fromClass', 'name')
      .populate('toClass', 'name')
      .populate('performedBy', 'name')
      .sort({ performedAt: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Promotion.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});
