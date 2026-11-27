const Registration = require('../models/Registration');
const Session = require('../models/Session');
const RegistrationLog = require('../models/RegistrationLog');
const { expireOverdueHolds } = require('./expiryService');
const { evaluateSessionCapacity } = require('./alertService');

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function toCsvRow(cells) {
  return cells.map(escapeCsvCell).join(',');
}

/**
 * Parses raw CSV text into normalized row objects using the header row.
 * Handles quoted values and CRLF/LF line endings.
 */
function parseCsvText(csvText) {
  const lines = String(csvText || '')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    return [];
  }

  const splitLine = (line) => {
    const result = [];
    let current = '';
    let inQuotes = false;

    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '"') {
        if (inQuotes && line[i + 1] === '"') {
          current += '"';
          i += 1;
        } else {
          inQuotes = !inQuotes;
        }
      } else if (ch === ',' && !inQuotes) {
        result.push(current.trim());
        current = '';
      } else {
        current += ch;
      }
    }
    result.push(current.trim());
    return result;
  };

  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  const rows = [];

  for (let i = 1; i < lines.length; i += 1) {
    const values = splitLine(lines[i]);
    const rowObj = { _rowNumber: i + 1 };
    headers.forEach((header, idx) => {
      rowObj[header] = values[idx] ?? '';
    });
    rows.push(rowObj);
  }

  return rows;
}

/**
 * Bulk-imports attendee registrations into a session with atomic seat checks.
 * Expected CSV columns: attendeeName (or name), attendeeEmail (or email), optional status (reserved|confirmed).
 */
async function importRegistrationsCsv({ sessionId, csvText, actorId, actorRole = 'organizer' }) {
  await expireOverdueHolds({ sessionId });

  const session = await Session.findById(sessionId);
  if (!session) {
    const err = new Error('Session not found');
    err.statusCode = 404;
    throw err;
  }

  const rows = parseCsvText(csvText);
  if (rows.length === 0) {
    const err = new Error('CSV must include a header row and at least one data row');
    err.statusCode = 400;
    throw err;
  }

  const holdMinutes = Number(process.env.HOLDING_WINDOW_MINUTES) || 10;
  const results = {
    totalRows: rows.length,
    createdCount: 0,
    importedCount: 0,
    duplicateCount: 0,
    invalidCount: 0,
    failedCount: 0,
    rows: [],
    created: [],
    duplicates: [],
    errors: [],
  };

  for (const row of rows) {
    const attendeeName = String(row.attendeename || row.name || '').trim();
    const attendeeEmail = String(row.attendeeemail || row.email || '').trim().toLowerCase();
    const requestedStatus = String(row.status || 'reserved').trim().toLowerCase();

    if (!attendeeName || !attendeeEmail) {
      const reason = 'Missing attendeeName/name or attendeeEmail/email';
      results.invalidCount += 1;
      results.failedCount += 1;
      results.errors.push({ row: row._rowNumber, reason });
      results.rows.push({
        row: row._rowNumber,
        attendeeName,
        attendeeEmail,
        outcome: 'invalid',
        reason,
      });
      continue;
    }

    if (!EMAIL_REGEX.test(attendeeEmail)) {
      const reason = `Invalid email address "${attendeeEmail}"`;
      results.invalidCount += 1;
      results.failedCount += 1;
      results.errors.push({ row: row._rowNumber, reason });
      results.rows.push({
        row: row._rowNumber,
        attendeeName,
        attendeeEmail,
        outcome: 'invalid',
        reason,
      });
      continue;
    }

    if (!['reserved', 'confirmed'].includes(requestedStatus)) {
      const reason = `Invalid status "${requestedStatus}" (use reserved or confirmed)`;
      results.invalidCount += 1;
      results.failedCount += 1;
      results.errors.push({ row: row._rowNumber, reason });
      results.rows.push({
        row: row._rowNumber,
        attendeeName,
        attendeeEmail,
        outcome: 'invalid',
        reason,
      });
      continue;
    }

    // Prevent duplicate active registration for the same email in this session
    const duplicateActive = await Registration.findOne({
      sessionId: session._id,
      attendeeEmail,
      status: { $in: ['reserved', 'confirmed', 'checked_in'] },
    });

    if (duplicateActive) {
      const reason = `Attendee ${attendeeEmail} already has an active registration in this session`;
      results.duplicateCount += 1;
      results.failedCount += 1;
      results.duplicates.push({ row: row._rowNumber, attendeeEmail, reason });
      results.errors.push({ row: row._rowNumber, reason });
      results.rows.push({
        row: row._rowNumber,
        attendeeName,
        attendeeEmail,
        outcome: 'duplicate',
        reason,
      });
      continue;
    }

    // Atomically increment activeSeats only if capacity allows
    const updatedSession = await Session.findOneAndUpdate(
      {
        _id: session._id,
        $expr: { $lt: ['$activeSeats', '$capacity'] },
      },
      {
        $inc: { activeSeats: 1 },
      },
      { new: true }
    );

    if (!updatedSession) {
      const reason = `Session is at full capacity (${session.capacity}/${session.capacity})`;
      results.invalidCount += 1;
      results.failedCount += 1;
      results.errors.push({ row: row._rowNumber, reason });
      results.rows.push({
        row: row._rowNumber,
        attendeeName,
        attendeeEmail,
        outcome: 'invalid',
        reason,
      });
      continue;
    }

    const now = new Date();
    const expiresAt =
      requestedStatus === 'reserved'
        ? new Date(now.getTime() + holdMinutes * 60 * 1000)
        : null;

    let reg;
    try {
      reg = await Registration.create({
        sessionId: session._id,
        eventId: session.eventId,
        attendeeName,
        attendeeEmail,
        status: requestedStatus,
        reservedAt: now,
        expiresAt,
        checkedInAt: null,
      });
    } catch (createErr) {
      await Session.updateOne(
        { _id: session._id, activeSeats: { $gt: 0 } },
        { $inc: { activeSeats: -1 } }
      );
      throw createErr;
    }

    await RegistrationLog.create({
      registrationId: reg._id,
      sessionId: session._id,
      eventId: session.eventId,
      action: 'imported',
      fromStatus: null,
      toStatus: requestedStatus,
      actorId: actorId || null,
      actorRole,
      note: `Imported via CSV (row ${row._rowNumber})`,
    });

    await evaluateSessionCapacity(session._id);

    results.createdCount += 1;
    results.importedCount += 1;
    results.created.push(reg);
    results.rows.push({
      row: row._rowNumber,
      attendeeName,
      attendeeEmail,
      outcome: 'created',
      reason: `Created as ${requestedStatus}`,
      registrationId: reg._id,
    });
  }

  return results;
}

function buildRegistrationsCsv(registrations) {
  const headers = [
    'id',
    'eventName',
    'sessionTitle',
    'attendeeName',
    'attendeeEmail',
    'status',
    'reservedAt',
    'expiresAt',
    'checkedInAt',
    'createdAt',
  ];

  const lines = [toCsvRow(headers)];
  for (const reg of registrations) {
    const eventName =
      reg.eventId && typeof reg.eventId === 'object' ? reg.eventId.name : reg.eventId;
    const sessionTitle =
      reg.sessionId && typeof reg.sessionId === 'object'
        ? reg.sessionId.title
        : reg.sessionId;

    lines.push(
      toCsvRow([
        reg._id,
        eventName,
        sessionTitle,
        reg.attendeeName,
        reg.attendeeEmail,
        reg.status,
        reg.reservedAt ? new Date(reg.reservedAt).toISOString() : '',
        reg.expiresAt ? new Date(reg.expiresAt).toISOString() : '',
        reg.checkedInAt ? new Date(reg.checkedInAt).toISOString() : '',
        reg.createdAt ? new Date(reg.createdAt).toISOString() : '',
      ])
    );
  }

  return lines.join('\n');
}

function buildAuditLogsCsv(logs) {
  const headers = [
    'logId',
    'registrationId',
    'eventId',
    'sessionId',
    'action',
    'fromStatus',
    'toStatus',
    'actorId',
    'actorRole',
    'note',
    'createdAt',
  ];

  const lines = [toCsvRow(headers)];
  for (const log of logs) {
    lines.push(
      toCsvRow([
        log._id,
        log.registrationId,
        log.eventId,
        log.sessionId,
        log.action,
        log.fromStatus ?? '',
        log.toStatus,
        log.actorId ?? '',
        log.actorRole,
        log.note ?? '',
        log.createdAt ? new Date(log.createdAt).toISOString() : '',
      ])
    );
  }

  return lines.join('\n');
}

module.exports = {
  parseCsvText,
  importRegistrationsCsv,
  buildRegistrationsCsv,
  buildAuditLogsCsv,
};
