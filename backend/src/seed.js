require('dotenv').config();
const mongoose = require('mongoose');
const bcrypt = require('bcryptjs');

const { connectDB } = require('./config/db');
const User = require('./models/User');
const Event = require('./models/Event');
const Session = require('./models/Session');
const Registration = require('./models/Registration');
const RegistrationLog = require('./models/RegistrationLog');
const CapacityAlert = require('./models/CapacityAlert');

function daysAgo(days, hour = 10, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() - days);
  d.setUTCHours(hour, minute, 0, 0);
  return d;
}

function daysFromNow(days, hour = 10, minute = 0) {
  const d = new Date();
  d.setUTCDate(d.getUTCDate() + days);
  d.setUTCHours(hour, minute, 0, 0);
  return d;
}

async function seed() {
  await connectDB();

  // Clear existing data so re-running seed produces a clean, predictable state
  await Promise.all([
    CapacityAlert.deleteMany({}),
    RegistrationLog.deleteMany({}),
    Registration.deleteMany({}),
    Session.deleteMany({}),
    Event.deleteMany({}),
    User.deleteMany({}),
  ]);

  const organizerPasswordHash = await bcrypt.hash('Organizer@123', 10);
  const staffPasswordHash = await bcrypt.hash('Staff@123', 10);

  const [organizer, staffOne, staffTwo] = await User.insertMany([
    {
      name: 'Janhvi Srivastava',
      email: 'organizer@demo.local',
      passwordHash: organizerPasswordHash,
      role: 'organizer',
    },
    {
      name: 'Aarav Staff',
      email: 'staff1@demo.local',
      passwordHash: staffPasswordHash,
      role: 'staff',
    },
    {
      name: 'Meera Staff',
      email: 'staff2@demo.local',
      passwordHash: staffPasswordHash,
      role: 'staff',
    },
  ]);

  const [techSummit, productWorkshop, archivedMeetup] = await Event.insertMany([
    {
      name: 'DevCon India 2026',
      description: 'Full-stack engineering sessions, workshops, and live demos.',
      startDate: daysAgo(1),
      endDate: daysFromNow(5),
      venue: 'India Expo Centre, Greater Noida',
      isArchived: false,
      createdBy: organizer._id,
    },
    {
      name: 'Product & Ops Summit',
      description: 'Hands-on operational playbooks and capacity planning tracks.',
      startDate: daysFromNow(2),
      endDate: daysFromNow(9),
      venue: 'NCR Convention Hall, Ghaziabad',
      isArchived: false,
      createdBy: organizer._id,
    },
    {
      name: 'Autumn Backend Meetup',
      description: 'Archived community meetup from earlier in the season.',
      startDate: daysAgo(30),
      endDate: daysAgo(29),
      venue: 'Community Hub, Delhi NCR',
      isArchived: true,
      createdBy: organizer._id,
    },
  ]);

  // Session 1: Today's session assigned to staffOne
  // Session 2: Full capacity session (capacity: 3, activeSeats: 3) assigned to staffOne & staffTwo
  // Session 3: Upcoming workshop session assigned to staffTwo
  // Session 4: Archived event session
  const [sessionToday, sessionFull, sessionWorkshop, sessionArchived] = await Session.insertMany([
    {
      eventId: techSummit._id,
      title: 'Distributed Systems & Atomic Seat Locking',
      startTime: daysFromNow(0, 14, 0),
      durationMins: 90,
      location: 'Hall A',
      capacity: 10,
      activeSeats: 4,
      assignedStaff: [staffOne._id],
    },
    {
      eventId: techSummit._id,
      title: 'High-Concurrency Node & MongoDB Deep Dive',
      startTime: daysFromNow(1, 11, 0),
      durationMins: 120,
      location: 'Lab 2',
      capacity: 3,
      activeSeats: 3,
      assignedStaff: [staffOne._id, staffTwo._id],
    },
    {
      eventId: productWorkshop._id,
      title: 'Event Operations & Check-in Workflows',
      startTime: daysFromNow(3, 10, 30),
      durationMins: 90,
      location: 'Room 101',
      capacity: 8,
      activeSeats: 2,
      assignedStaff: [staffTwo._id],
    },
    {
      eventId: archivedMeetup._id,
      title: 'Postmortem: Scaling APIs',
      startTime: daysAgo(29, 15, 0),
      durationMins: 60,
      location: 'Auditorium',
      capacity: 50,
      activeSeats: 0,
      assignedStaff: [staffOne._id],
    },
  ]);

  const now = new Date();
  const tenMinsLater = new Date(now.getTime() + 10 * 60 * 1000);
  const pastExpiry = new Date(now.getTime() - 15 * 60 * 1000);

  const registrations = await Registration.insertMany([
    // sessionToday (4 active seats: 2 checked_in, 1 confirmed, 1 reserved)
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Rohan Verma',
      attendeeEmail: 'rohan.verma@example.com',
      status: 'checked_in',
      reservedAt: daysAgo(2, 9, 0),
      expiresAt: daysAgo(2, 9, 10),
      checkedInAt: daysAgo(0, 9, 15),
    },
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Ananya Sharma',
      attendeeEmail: 'ananya.sharma@example.com',
      status: 'checked_in',
      reservedAt: daysAgo(1, 12, 0),
      expiresAt: daysAgo(1, 12, 10),
      checkedInAt: daysAgo(0, 9, 30),
    },
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Kabir Nair',
      attendeeEmail: 'kabir.nair@example.com',
      status: 'confirmed',
      reservedAt: daysAgo(1, 14, 0),
      expiresAt: daysAgo(1, 14, 10),
      checkedInAt: null,
    },
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Priya Menon',
      attendeeEmail: 'priya.menon@example.com',
      status: 'reserved',
      reservedAt: now,
      expiresAt: tenMinsLater,
      checkedInAt: null,
    },
    // Non-active statuses on sessionToday (cancelled & expired)
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Vikram Joshi',
      attendeeEmail: 'vikram.joshi@example.com',
      status: 'cancelled',
      reservedAt: daysAgo(3, 10, 0),
      expiresAt: daysAgo(3, 10, 10),
      checkedInAt: null,
    },
    {
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      attendeeName: 'Neha Gupta',
      attendeeEmail: 'neha.gupta@example.com',
      status: 'expired',
      reservedAt: daysAgo(2, 8, 0),
      expiresAt: pastExpiry,
      checkedInAt: null,
    },

    // sessionFull (3 active seats = 100% of capacity 3)
    {
      sessionId: sessionFull._id,
      eventId: techSummit._id,
      attendeeName: 'Siddharth Rao',
      attendeeEmail: 'siddharth.rao@example.com',
      status: 'checked_in',
      reservedAt: daysAgo(4, 11, 0),
      expiresAt: daysAgo(4, 11, 10),
      checkedInAt: daysAgo(1, 10, 0),
    },
    {
      sessionId: sessionFull._id,
      eventId: techSummit._id,
      attendeeName: 'Divya Iyer',
      attendeeEmail: 'divya.iyer@example.com',
      status: 'confirmed',
      reservedAt: daysAgo(3, 16, 0),
      expiresAt: daysAgo(3, 16, 10),
      checkedInAt: null,
    },
    {
      sessionId: sessionFull._id,
      eventId: techSummit._id,
      attendeeName: 'Arjun Patel',
      attendeeEmail: 'arjun.patel@example.com',
      status: 'confirmed',
      reservedAt: daysAgo(2, 17, 0),
      expiresAt: daysAgo(2, 17, 10),
      checkedInAt: null,
    },

    // sessionWorkshop (2 active seats)
    {
      sessionId: sessionWorkshop._id,
      eventId: productWorkshop._id,
      attendeeName: 'Kavita Das',
      attendeeEmail: 'kavita.das@example.com',
      status: 'confirmed',
      reservedAt: daysAgo(1, 15, 0),
      expiresAt: daysAgo(1, 15, 10),
      checkedInAt: null,
    },
    {
      sessionId: sessionWorkshop._id,
      eventId: productWorkshop._id,
      attendeeName: 'Manish Tiwari',
      attendeeEmail: 'manish.tiwari@example.com',
      status: 'reserved',
      reservedAt: now,
      expiresAt: tenMinsLater,
      checkedInAt: null,
    },

    // sessionArchived (historical record)
    {
      sessionId: sessionArchived._id,
      eventId: archivedMeetup._id,
      attendeeName: 'Sneha Kulkarni',
      attendeeEmail: 'sneha.kulkarni@example.com',
      status: 'checked_in',
      reservedAt: daysAgo(31, 10, 0),
      expiresAt: daysAgo(31, 10, 10),
      checkedInAt: daysAgo(29, 15, 5),
    },
  ]);

  const [regRohan, regAnanya, regKabir, regPriya, regVikram, regNeha, regSiddharth] = registrations;

  const logs = [
    {
      registrationId: regRohan._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'created_hold',
      fromStatus: null,
      toStatus: 'reserved',
      actorId: null,
      actorRole: 'guest',
      note: 'Initial seat hold created',
      createdAt: daysAgo(2, 9, 0),
    },
    {
      registrationId: regRohan._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'confirmed',
      fromStatus: 'reserved',
      toStatus: 'confirmed',
      actorId: organizer._id,
      actorRole: 'organizer',
      note: 'Registration confirmed',
      createdAt: daysAgo(2, 9, 5),
    },
    {
      registrationId: regRohan._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'checked_in',
      fromStatus: 'confirmed',
      toStatus: 'checked_in',
      actorId: staffOne._id,
      actorRole: 'staff',
      note: 'Checked in at venue desk',
      createdAt: daysAgo(0, 9, 15),
    },
    {
      registrationId: regAnanya._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'checked_in',
      fromStatus: 'confirmed',
      toStatus: 'checked_in',
      actorId: staffOne._id,
      actorRole: 'staff',
      note: 'Checked in at venue desk',
      createdAt: daysAgo(0, 9, 30),
    },
    {
      registrationId: regKabir._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'confirmed',
      fromStatus: 'reserved',
      toStatus: 'confirmed',
      actorId: organizer._id,
      actorRole: 'organizer',
      note: 'Confirmed registration',
      createdAt: daysAgo(1, 14, 4),
    },
    {
      registrationId: regPriya._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'created_hold',
      fromStatus: null,
      toStatus: 'reserved',
      actorId: null,
      actorRole: 'guest',
      note: '10-minute hold active',
      createdAt: now,
    },
    {
      registrationId: regVikram._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'cancelled',
      fromStatus: 'confirmed',
      toStatus: 'cancelled',
      actorId: organizer._id,
      actorRole: 'organizer',
      note: 'Attendee requested cancellation',
      createdAt: daysAgo(2, 11, 0),
    },
    {
      registrationId: regNeha._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'expired',
      fromStatus: 'reserved',
      toStatus: 'expired',
      actorId: null,
      actorRole: 'system',
      note: 'Hold expired automatically',
      createdAt: daysAgo(2, 8, 12),
    },
    {
      registrationId: regSiddharth._id,
      sessionId: sessionFull._id,
      eventId: techSummit._id,
      action: 'checked_in',
      fromStatus: 'confirmed',
      toStatus: 'checked_in',
      actorId: staffTwo._id,
      actorRole: 'staff',
      note: 'Checked into Lab 2',
      createdAt: daysAgo(1, 10, 0),
    },
  ];

  // Add historical check-in logs across the past 13 days so 14-day charts have rich series data
  for (let d = 1; d <= 13; d++) {
    logs.push({
      registrationId: regRohan._id,
      sessionId: sessionToday._id,
      eventId: techSummit._id,
      action: 'checked_in',
      fromStatus: 'confirmed',
      toStatus: 'checked_in',
      actorId: staffOne._id,
      actorRole: 'staff',
      note: `Historical check-in sample (day -${d})`,
      createdAt: daysAgo(d, 10, 15),
    });
  }

  await RegistrationLog.insertMany(logs);

  await CapacityAlert.create({
    sessionId: sessionFull._id,
    eventId: techSummit._id,
    thresholdPct: 100,
    utilizationPct: 100,
    activeSeatsAtTrigger: 3,
    capacityAtTrigger: 3,
    status: 'active',
  });

  console.log('Seed completed successfully.');
  console.log('Demo Organizer: organizer@demo.local / Organizer@123');
  console.log('Demo Staff 1:   staff1@demo.local / Staff@123');
  console.log('Demo Staff 2:   staff2@demo.local / Staff@123');
}

seed()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exitCode = 1;
  })
  .finally(async () => {
    await mongoose.connection.close();
  });