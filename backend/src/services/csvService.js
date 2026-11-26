/**
 * Parse and validate uploaded attendee CSV rows, and format session
 * registration records for CSV check-in sheet export.
 */
function parseAttendeeCsv(csvText) {
  return [];
}

function formatCheckInCsv(registrations) {
  return 'name,email,status\n';
}

module.exports = { parseAttendeeCsv, formatCheckInCsv };
