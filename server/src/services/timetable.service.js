import { TimetableEntry } from '../models/TimetableEntry.js';

export function toMinutes(value) {
  const [hours, minutes] = String(value).split(':').map(Number);
  return hours * 60 + minutes;
}

export function rangesOverlap(startA, endA, startB, endB) {
  const aStart = toMinutes(startA);
  const aEnd = toMinutes(endA);
  const bStart = toMinutes(startB);
  const bEnd = toMinutes(endB);
  return aStart < bEnd && aEnd > bStart;
}

// A teacher cannot be in two places at once, and a class cannot have two
// simultaneous periods. Academic years are checked independently.
export async function findTimetableConflicts({
  class: classId,
  teacher,
  dayOfWeek,
  startTime,
  endTime,
  academicYear,
  excludeId,
}) {
  const filter = {
    dayOfWeek,
    isActive: true,
    $or: [{ class: classId }, { teacher }],
  };
  if (academicYear) filter.academicYear = academicYear;
  if (excludeId) filter._id = { $ne: excludeId };

  const candidates = await TimetableEntry.find(filter)
    .populate('class', 'name')
    .populate('teacher', 'name')
    .lean();

  return candidates
    .filter((entry) => rangesOverlap(startTime, endTime, entry.startTime, entry.endTime))
    .map((entry) => ({
      entryId: entry._id,
      reason:
        String(entry.class?._id || entry.class) === String(classId)
          ? 'Another period is already scheduled for this class at this time'
          : 'Teacher is already assigned to another class at this time',
      class: entry.class?.name || '—',
      teacher: entry.teacher?.name || '—',
      startTime: entry.startTime,
      endTime: entry.endTime,
      period: entry.period,
    }));
}
