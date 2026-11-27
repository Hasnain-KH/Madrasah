import { CalendarEvent } from '../models/CalendarEvent.js';
import { Student } from '../models/Student.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { forbidden, notFound } from '../utils/apiError.js';
import { getPagination, paginationMeta, parseDate, sendSuccess } from '../utils/http.js';
import { accessibleStudentIdsForUser } from '../services/advancedAccess.js';
import { canViewCalendarEvent } from '../services/advancedAccess.js';
import { notifyUsers } from '../services/notification.service.js';
import { recordAudit } from '../services/audit.service.js';
import { pdfHeading, pdfTable, streamPdf } from '../services/document.service.js';

async function visibleFilter(req) {
  // Cancelled events are hidden by default but can be reviewed explicitly so
  // administrators retain an accurate history without cluttering the calendar.
  const status = req.query.status === 'cancelled' ? 'cancelled' : 'scheduled';
  const filter = { status };
  if (req.user.role !== 'admin') filter.audience = req.user.role;
  if (req.query.type) filter.type = String(req.query.type);
  if (req.query.classId && /^[0-9a-fA-F]{24}$/.test(req.query.classId)) {
    filter.class = req.query.classId;
  }
  if (req.query.academicYear) filter.academicYear = String(req.query.academicYear).slice(0, 20);

  if (req.query.from || req.query.to) {
    filter.$and = [];
    if (req.query.from) filter.$and.push({ endDate: { $gte: new Date(req.query.from) } });
    if (req.query.to) filter.$and.push({ startDate: { $lte: new Date(req.query.to) } });
  }
  return filter;
}

export const listCalendarEvents = asyncHandler(async (req, res) => {
  const { page, limit, skip } = getPagination(req.query);
  const filter = await visibleFilter(req);
  const [events, total] = await Promise.all([
    CalendarEvent.find(filter)
      .populate('class', 'name')
      .sort({ startDate: 1 })
      .skip(skip)
      .limit(limit)
      .lean(),
    CalendarEvent.countDocuments(filter),
  ]);
  let items = events;
  if (req.user.role === 'parent' && items.length) {
    const studentIds = await accessibleStudentIdsForUser(req);
    const children = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
    const classIds = new Set(children.map((item) => String(item.currentClass || '')));
    items = items.filter((event) => !event.class || classIds.has(String(event.class._id || event.class)));
  }
  return sendSuccess(res, items, 200, paginationMeta(total, page, limit));
});

export const upcomingCalendarEvents = asyncHandler(async (req, res) => {
  const result = await listCalendarEventsImpl(req, { upcoming: true });
  return sendSuccess(res, result);
});

async function listCalendarEventsImpl(req, options = {}) {
  const filter = await visibleFilter(req);
  if (options.upcoming) filter.startDate = { $gte: new Date() };
  let events = await CalendarEvent.find(filter)
    .populate('class', 'name')
    .sort({ startDate: 1 })
    .limit(options.limit || 100)
    .lean();
  if (req.user.role === 'parent' && events.length) {
    const studentIds = await accessibleStudentIdsForUser(req);
    const children = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
    const classIds = new Set(children.map((item) => String(item.currentClass || '')));
    events = events.filter((event) => !event.class || classIds.has(String(event.class._id || event.class)));
  }
  return events;
}

export const getCalendarEvent = asyncHandler(async (req, res) => {
  const event = await CalendarEvent.findById(req.params.id).populate('class', 'name').lean();
  if (!event || (event.status === 'cancelled' && req.user.role !== 'admin')) throw notFound('Event not found');
  if (!canViewCalendarEvent(event, req.user.role)) throw forbidden('This event is not visible to your role');
  if (req.user.role === 'parent' && event.class) {
    const studentIds = await accessibleStudentIdsForUser(req);
    const children = await Student.find({ _id: { $in: studentIds } }).select('currentClass').lean();
    if (!children.some((item) => String(item.currentClass) === String(event.class._id || event.class))) {
      throw forbidden('This event is not relevant to your children');
    }
  }
  return sendSuccess(res, event);
});

export const createCalendarEvent = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const { classId, ...body } = req.body;
  const event = await CalendarEvent.create({
    ...body,
    ...(classId ? { class: classId } : {}),
    startDate: parseDate(req.body.startDate),
    endDate: parseDate(req.body.endDate),
    audience: req.body.audience?.length ? req.body.audience : ['admin', 'teacher', 'parent'],
    createdBy: req.user._id,
  });
  await notifyAudience(event);
  await recordAudit({
    req,
    action: 'CALENDAR_EVENT_CREATED',
    resourceType: 'CalendarEvent',
    resourceId: event._id,
    details: { type: event.type, title: event.title },
  });
  return sendSuccess(res, event, 201);
});

export const updateCalendarEvent = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const event = await CalendarEvent.findById(req.params.id);
  if (!event) throw notFound('Event not found');
  const { classId, ...body } = req.body;
  Object.assign(event, body);
  if (classId) event.class = classId;
  if (req.body.startDate) event.startDate = parseDate(req.body.startDate);
  if (req.body.endDate) event.endDate = parseDate(req.body.endDate);
  await event.save();
  await recordAudit({
    req,
    action: 'CALENDAR_EVENT_UPDATED',
    resourceType: 'CalendarEvent',
    resourceId: event._id,
    details: req.body,
  });
  return sendSuccess(res, event);
});

export const cancelCalendarEvent = asyncHandler(async (req, res) => {
  if (req.user.role !== 'admin') throw forbidden();
  const event = await CalendarEvent.findById(req.params.id);
  if (!event) throw notFound('Event not found');
  event.status = 'cancelled';
  event.cancellationReason = req.body.reason;
  await event.save();
  await recordAudit({
    req,
    action: 'CALENDAR_EVENT_CANCELLED',
    resourceType: 'CalendarEvent',
    resourceId: event._id,
    details: { reason: req.body.reason },
  });
  return sendSuccess(res, event);
});

async function notifyAudience(event) {
  const { User } = await import('../models/User.js');
  const recipients = await User.find({ role: { $in: event.audience || [] }, isActive: true }).select('_id role').lean();
  for (const role of ['admin', 'teacher', 'parent']) {
    const ids = recipients.filter((item) => item.role === role).map((item) => item._id);
    if (!ids.length) continue;
    await notifyUsers({
      recipients: ids,
      role,
      type: 'calendar_event',
      title: `Calendar: ${event.title}`,
      message: `${new Date(event.startDate).toISOString().slice(0, 10)} — ${event.description || event.type.replaceAll('_', ' ')}`,
      relatedId: event._id,
      relatedModel: 'CalendarEvent',
      link: role === 'parent' ? '/parent/calendar' : role === 'teacher' ? '/teacher/calendar' : '/admin/calendar',
    });
  }
}

export const exportCalendarPdf = asyncHandler(async (req, res) => {
  const events = await listCalendarEventsImpl(req, { limit: 300 });
  streamPdf(res, 'academic-calendar.pdf', (doc) => {
    pdfHeading(doc, 'Academic Calendar', `Generated ${new Date().toISOString().slice(0, 10)}`);
    pdfTable(doc, {
      headers: ['Start', 'End', 'Type', 'Title', 'Audience'],
      widths: [75, 75, 110, 165, 100],
      rows: events.map((event) => [
        new Date(event.startDate).toISOString().slice(0, 10),
        new Date(event.endDate).toISOString().slice(0, 10),
        event.type.replaceAll('_', ' '),
        event.title,
        (event.audience || []).join(', '),
      ]),
    });
  });
  await recordAudit({ req, action: 'CALENDAR_EXPORTED', resourceType: 'CalendarEvent' });
});
