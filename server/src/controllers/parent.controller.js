import { Parent } from '../models/Parent.js';
import { User } from '../models/User.js';
import { StudentGuardian } from '../models/StudentGuardian.js';
import { Student } from '../models/Student.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { notFound, conflict } from '../utils/apiError.js';
import { sendSuccess } from '../utils/http.js';
import { parentProfileForUser, getAccessibleStudent } from '../utils/scope.js';
import { buildStudentReport } from '../services/report.service.js';
import { notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';

const editableFields = ['name', 'phone', 'email', 'relation', 'address', 'occupation', 'isActive'];

function pickEditable(body) {
  return editableFields.reduce((result, field) => {
    if (body[field] !== undefined) result[field] = body[field];
    return result;
  }, {});
}

export const listParents = asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.isActive !== undefined) filter.isActive = req.query.isActive === 'true';
  const parents = await Parent.find(filter)
    .populate('user', 'email isActive')
    .sort({ name: 1 })
    .lean();
  return sendSuccess(res, parents);
});

export const createParent = asyncHandler(async (req, res) => {
  const { name, email, password, ...profile } = req.body;
  if (await User.exists({ email })) throw conflict('A user with this email already exists');
  let user;
  let parent;
  try {
    user = await User.create({
      name,
      email,
      password,
      role: 'parent',
      isActive: profile.isActive,
      mustChangePassword: true,
    });
    parent = await Parent.create({ ...profile, name, email, user: user._id, createdBy: req.user._id });
    user.profileRef = parent._id;
    user.profileModel = 'Parent';
    await user.save({ validateBeforeSave: false });
    await notifyUsers({
      recipients: [user._id],
      role: 'parent',
      type: 'system',
      title: 'Your parent account is ready',
      message: 'An administrator has created your madrasa parent account.',
      link: '/parent',
    });
    await recordAudit({ req, action: 'PARENT_CREATED', resourceType: 'Parent', resourceId: parent._id });
    return sendSuccess(res, parent, 201);
  } catch (error) {
    if (parent) await Parent.deleteOne({ _id: parent._id });
    if (user) await User.deleteOne({ _id: user._id });
    throw error;
  }
});

export const getParent = asyncHandler(async (req, res) => {
  const parent = await Parent.findById(req.params.id).populate('user', 'email isActive').lean();
  if (!parent) throw notFound('Parent not found');
  const links = await StudentGuardian.find({ parent: parent._id })
    .populate('student', 'firstName lastName admissionNumber')
    .lean();
  return sendSuccess(res, { ...parent, links });
});

export const updateParent = asyncHandler(async (req, res) => {
  const changes = pickEditable(req.body);
  const parent = await Parent.findByIdAndUpdate(req.params.id, changes, {
    new: true,
    runValidators: true,
  }).lean();
  if (!parent) throw notFound('Parent not found');
  if (parent.user && (changes.name || changes.email || changes.isActive !== undefined)) {
    await User.findByIdAndUpdate(parent.user, {
      ...(changes.name ? { name: changes.name } : {}),
      ...(changes.email ? { email: changes.email } : {}),
      ...(changes.isActive !== undefined ? { isActive: changes.isActive } : {}),
    });
  }
  await recordAudit({
    req,
    action: 'PARENT_UPDATED',
    resourceType: 'Parent',
    resourceId: parent._id,
    details: { fields: Object.keys(changes) },
  });
  return sendSuccess(res, parent);
});

export const deactivateParent = asyncHandler(async (req, res) => {
  const parent = await Parent.findByIdAndUpdate(req.params.id, { isActive: false }, { new: true }).lean();
  if (!parent) throw notFound('Parent not found');
  if (parent.user) await User.findByIdAndUpdate(parent.user, { isActive: false });
  await recordAudit({ req, action: 'PARENT_DEACTIVATED', resourceType: 'Parent', resourceId: parent._id });
  return sendSuccess(res, parent);
});

export const linkStudent = asyncHandler(async (req, res) => {
  const parent = await Parent.findById(req.params.id);
  if (!parent) throw notFound('Parent not found');
  const student = await Student.findById(req.body.student);
  if (!student) throw notFound('Student not found');
  const existing = await StudentGuardian.findOne({ parent: parent._id, student: student._id });
  if (existing) {
    existing.isActive = true;
    existing.relation = req.body.relation || existing.relation;
    existing.isPrimary = req.body.isPrimary ?? existing.isPrimary;
    await existing.save();
    await recordAudit({
      req,
      action: 'GUARDIAN_LINK_UPDATED',
      resourceType: 'StudentGuardian',
      resourceId: existing._id,
      details: { student: student._id },
    });
    return sendSuccess(res, existing);
  }
  const link = await StudentGuardian.create({
    parent: parent._id,
    student: student._id,
    relation: req.body.relation,
    isPrimary: req.body.isPrimary,
    createdBy: req.user._id,
  });
  await recordAudit({
    req,
    action: 'GUARDIAN_LINK_CREATED',
    resourceType: 'StudentGuardian',
    resourceId: link._id,
    details: { student: student._id },
  });
  return sendSuccess(res, link, 201);
});

export const unlinkStudent = asyncHandler(async (req, res) => {
  const link = await StudentGuardian.findOneAndUpdate(
    { parent: req.params.id, student: req.params.studentId },
    { isActive: false },
    { new: true },
  ).lean();
  if (!link) throw notFound('Guardian link not found');
  await recordAudit({
    req,
    action: 'GUARDIAN_LINK_REMOVED',
    resourceType: 'StudentGuardian',
    resourceId: link._id,
    details: { student: link.student },
  });
  return sendSuccess(res, link);
});

export const myChildren = asyncHandler(async (req, res) => {
  const parent = await Parent.findOne({ user: req.user._id, isActive: true }).lean();
  if (!parent) throw notFound('Parent profile not found');
  const links = await StudentGuardian.find({ parent: parent._id, isActive: true })
    .select('student relation isPrimary')
    .lean();
  const students = await Student.find({ _id: { $in: links.map((item) => item.student) } })
    .populate('currentClass', 'name category')
    .populate('assignedTeacher', 'name')
    .lean();
  const children = students.map((student) => {
    const link = links.find((item) => String(item.student) === String(student._id));
    return { ...student, relation: link?.relation, isPrimary: link?.isPrimary };
  });
  return sendSuccess(res, children);
});

export const childReport = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id);
  const report = await buildStudentReport(student._id, req.query);
  return sendSuccess(res, report);
});
