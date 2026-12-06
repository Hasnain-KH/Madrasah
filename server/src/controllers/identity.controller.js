import crypto from 'node:crypto';
import { AcademicYear } from '../models/AcademicYear.js';
import { ApprovalRequest } from '../models/ApprovalRequest.js';
import { Certificate } from '../models/Certificate.js';
import { Class } from '../models/Class.js';
import { ParaCompletion } from '../models/ParaCompletion.js';
import { ParaTest } from '../models/ParaTest.js';
import { Student } from '../models/Student.js';
import { env } from '../config/env.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { badRequest, forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, sendSuccess } from '../utils/http.js';
import { resolvePhotoUrl } from '../utils/photo.js';
import { getAccessibleStudent, requireAccessibleClass } from '../utils/scope.js';
import { accessibleStudentIdsForUser } from '../services/advancedAccess.js';
import { notifyParentsOfStudent } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { streamPdf } from '../services/document.service.js';

async function activeYearLabel() {
  const current = await AcademicYear.findOne({ isCurrent: true }).select('label').lean();
  return current?.label || new Date().getFullYear().toString();
}

function cardData(student, { includeContact = false } = {}) {
  const data = {
    studentId: student._id,
    name: `${student.firstName} ${student.lastName}`.trim(),
    admissionNumber: student.admissionNumber,
    className: student.currentClass?.name || '—',
    category: student.currentClass?.category || student.educationalLevel || '—',
    academicYear: student.currentClass?.academicYear || '',
    photoUrl: resolvePhotoUrl(student),
    branding: {
      name: env.branding.name,
      logoUrl: env.branding.logoUrl || null,
      address: env.branding.address || null,
    },
  };
  // Emergency contact is opt-in and admin-only; teachers and parents never
  // receive extra contact fields through this endpoint.
  if (includeContact) {
    data.emergencyContact = {
      name: student.guardianName || null,
      phone: student.guardianPhone || null,
    };
  }
  return data;
}

export const getStudentIdCard = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher', 'parent'].includes(req.user.role)) throw forbidden();
  const student = await getAccessibleStudent(req, req.params.id, {
    populate: [{ path: 'currentClass', select: 'name category academicYear' }],
  });
  const includeContact = req.user.role === 'admin' && req.query.includeContact === 'true';
  return sendSuccess(res, cardData(student, { includeContact }));
});

export const bulkIdCards = asyncHandler(async (req, res) => {
  if (!['admin', 'teacher'].includes(req.user.role)) throw forbidden();
  const classDoc = await requireAccessibleClass(req, req.params.classId);
  const students = await Student.find({ currentClass: classDoc._id, isActive: true })
    .populate('currentClass', 'name category academicYear')
    .sort({ admissionNumber: 1 })
    .lean();
  const includeContact = req.user.role === 'admin' && req.query.includeContact === 'true';
  return sendSuccess(res, students.map((student) => cardData(student, { includeContact })));
});

export const exportIdCardPdf = asyncHandler(async (req, res) => {
  const student = await getAccessibleStudent(req, req.params.id, {
    populate: [{ path: 'currentClass', select: 'name category academicYear' }],
  });
  const card = cardData(student, { includeContact: req.user.role === 'admin' && req.query.includeContact === 'true' });
  streamPdf(res, `id-card-${student.admissionNumber}.pdf`, (doc) => {
    doc.rect(30, 30, 535, 300).lineWidth(1.5).stroke('#22996d');
    doc.fontSize(18).fillColor('#22996d').text(card.branding.name, 50, 50);
    doc.fontSize(11).fillColor('#333333').text('STUDENT ID CARD', 50, 75);
    doc.moveTo(50, 95).lineTo(545, 95).stroke('#d9e5df');
    doc.fontSize(13).fillColor('#111111').text(`Name: ${card.name}`, 50, 115);
    doc.fontSize(11).text(`Admission No: ${card.admissionNumber}`, 50, 145);
    doc.text(`Class: ${card.className}`, 50, 170);
    doc.text(`Academic Year: ${card.academicYear || ''}`, 50, 195);
    if (card.emergencyContact) {
      doc.text(`Emergency Contact: ${card.emergencyContact.name || '—'} / ${card.emergencyContact.phone || '—'}`, 50, 225);
    }
    doc.fontSize(9).fillColor('#666666').text('Issued by the Madrasa administration. Valid while enrollment is active.', 50, 285, { width: 480 });
  });
  await recordAudit({ req, action: 'ID_CARD_EXPORTED', resourceType: 'Student', resourceId: student._id });
});

async function accessibleCertificate(req, certificateId) {
  const certificate = await Certificate.findById(certificateId)
    .populate('student', 'firstName lastName admissionNumber')
    .lean();
  if (!certificate) throw notFound('Certificate not found');
  if (req.user.role === 'admin') return certificate;
  if (['parent', 'teacher'].includes(req.user.role)) {
    const ids = (await accessibleStudentIdsForUser(req)).map(String);
    if (ids.includes(String(certificate.student._id || certificate.student))) return certificate;
  }
  throw forbidden('You do not have access to this certificate');
}

async function assertCertificateEvidence(req) {
  const { type, student, evidence, approvalRequest } = req.body;
  if (['hifz_completion', 'nazra_completion'].includes(type)) {
    if (!approvalRequest) throw badRequest('Completion approval is required for this certificate');
    const approval = await ApprovalRequest.findOne({
      _id: approvalRequest,
      type: 'certificate_approval',
      status: 'approved',
      student,
    }).lean();
    if (!approval) throw badRequest('An approved completion approval is required before issuing this certificate');
    const requested = evidence?.completionType;
    if (!requested || String(approval.evidence?.completionType || '') !== String(requested)) {
      throw badRequest('Certificate evidence does not match the approved completion record');
    }
    return;
  }
  if (type === 'para_completion') {
    const paraNumber = Number(evidence?.paraNumber);
    if (!Number.isInteger(paraNumber) || paraNumber < 1 || paraNumber > 30) {
      throw badRequest('A valid para number is required');
    }
    if (!(await ParaCompletion.exists({ student, paraNumber }))) {
      throw badRequest('No verified para completion record exists for this student');
    }
  }
  if (type === 'examination_achievement') {
    if (!evidence?.testId) throw badRequest('A verified examination result is required');
    const test = await ParaTest.findOne({
      _id: evidence.testId,
      student,
      status: 'completed',
      result: 'pass',
    }).lean();
    if (!test) throw badRequest('No passed examination result exists for this certificate');
  }
}

async function uniqueCertificateNumber() {
  const year = new Date().getUTCFullYear();
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const suffix = crypto.randomBytes(4).toString('hex').toUpperCase();
    const candidate = `MMS-${year}-${suffix}`;
    if (!(await Certificate.exists({ certificateNumber: candidate }))) return candidate;
  }
  throw badRequest('Could not generate a unique certificate number');
}

export const listCertificates = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = {};
  if (req.user.role !== 'admin') {
    filter.student = { $in: await accessibleStudentIdsForUser(req) };
  }
  if (req.query.type) filter.type = String(req.query.type).slice(0, 60);
  if (req.query.status) filter.status = String(req.query.status).slice(0, 20);
  const [items, total] = await Promise.all([
    Certificate.find(filter)
      .populate('student', 'firstName lastName admissionNumber')
      .populate('issuedBy', 'name')
      .sort({ issueDate: -1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    Certificate.countDocuments(filter),
  ]);
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const getCertificate = asyncHandler(async (req, res) => {
  return sendSuccess(res, await accessibleCertificate(req, req.params.id));
});

export const issueCertificate = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  await getAccessibleStudent(req, req.body.student);
  await assertCertificateEvidence(req);
  const classDoc = await Class.findById(req.body.student ? (await Student.findById(req.body.student).select('currentClass').lean())?.currentClass : null)
    .select('name')
    .lean()
    .catch(() => null);

  const certificate = await Certificate.create({
    ...req.body,
    issueDate: req.body.issueDate ? new Date(req.body.issueDate) : new Date(),
    certificateNumber: await uniqueCertificateNumber(),
    academicYear: req.body.academicYear || (await activeYearLabel()),
    classSnapshot: classDoc?._id,
    className: classDoc?.name,
    issuedBy: req.user._id,
  });
  await notifyParentsOfStudent(certificate.student, {
    type: 'certificate_issued',
    title: 'Certificate issued',
    message: `${certificate.title} (${certificate.certificateNumber}) is now available.`,
    student: certificate.student,
    relatedId: certificate._id,
    relatedModel: 'Certificate',
    link: '/parent/certificates',
  });
  await recordAudit({
    req,
    action: 'CERTIFICATE_ISSUED',
    resourceType: 'Certificate',
    resourceId: certificate._id,
    details: { type: certificate.type, number: certificate.certificateNumber },
  });
  return sendSuccess(res, certificate, 201);
});

export const reprintCertificate = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const certificate = await Certificate.findById(req.params.id);
  if (!certificate || certificate.status !== 'issued') throw notFound('Certificate not found');
  certificate.printCount += 1;
  await certificate.save();
  await recordAudit({
    req,
    action: 'CERTIFICATE_REPRINTED',
    resourceType: 'Certificate',
    resourceId: certificate._id,
    details: { printCount: certificate.printCount },
  });
  return sendSuccess(res, certificate);
});

export const revokeCertificate = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const certificate = await Certificate.findById(req.params.id);
  if (!certificate || certificate.status !== 'issued') throw notFound('Certificate not found');
  certificate.status = 'revoked';
  certificate.revokedBy = req.user._id;
  certificate.revokedAt = new Date();
  certificate.revokeReason = req.body.reason || 'Administrative decision';
  await certificate.save();
  await recordAudit({
    req,
    action: 'CERTIFICATE_REVOKED',
    resourceType: 'Certificate',
    resourceId: certificate._id,
    details: { reason: certificate.revokeReason },
  });
  return sendSuccess(res, certificate);
});

export const exportCertificatePdf = asyncHandler(async (req, res) => {
  const certificate = await accessibleCertificate(req, req.params.id);
  streamPdf(res, `certificate-${certificate.certificateNumber}.pdf`, (doc) => {
    doc.rect(25, 25, 545, 380).lineWidth(2).stroke('#22996d');
    doc.rect(35, 35, 525, 360).lineWidth(1).stroke('#c9dbd2');
    doc.fontSize(20).fillColor('#22996d').text(env.branding.name, 60, 60, { align: 'center', width: 470 });
    doc.fontSize(24).fillColor('#111111').text('Certificate of Achievement', 60, 110, { align: 'center', width: 470 });
    doc.fontSize(12).fillColor('#555555').text(certificate.title, 60, 150, { align: 'center', width: 470 });
    doc.moveDown();
    doc.fontSize(14).fillColor('#111111').text('This is proudly presented to', 60, 190, { align: 'center', width: 470 });
    doc.fontSize(20).text(`${certificate.student?.firstName || ''} ${certificate.student?.lastName || ''}`.trim(), 60, 220, { align: 'center', width: 470 });
    doc.fontSize(11).fillColor('#444444').text(certificate.description, 80, 260, { align: 'center', width: 430 });
    doc.fontSize(10).text(`Certificate No: ${certificate.certificateNumber}`, 60, 325, { align: 'center', width: 470 });
    doc.text(`Issued: ${new Date(certificate.issueDate).toISOString().slice(0, 10)}`, 60, 345, { align: 'center', width: 470 });
    doc.text(`${certificate.signatoryName} — ${certificate.signatoryTitle}`, 60, 375, { align: 'center', width: 470 });
  });
  await recordAudit({ req, action: 'CERTIFICATE_EXPORTED', resourceType: 'Certificate', resourceId: certificate._id });
});
