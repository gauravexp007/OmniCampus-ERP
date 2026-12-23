import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  parseStructuredSyllabusText,
  getMatchingTimetableSlotsForSyllabus,
  scheduleSyllabusTopics,
} from '../src/utils/syllabusScheduler';
import { TimetableSlot, LecturePlanItem } from '../src/types';

const SAMPLE_CSV_SYLLABUS = `Unit, Topics
Unit 1: Foundations & Neural Networks, Introduction to Deep Learning, Perceptron & Activation Functions, Feedforward Neural Networks, Backpropagation Algorithm, Gradient Descent & Optimizers
Unit 2: Convolutional Neural Networks, Convolution & Pooling Operations, CNN Architectures (LeNet, AlexNet, VGG), ResNet & Skip Connections, Transfer Learning & Fine-Tuning
Unit 3: Sequence Modeling & Attention, Recurrent Neural Networks (RNN), LSTM & GRU Networks, Attention Mechanism, Transformer Architecture
Unit 4: Generative Models & Deployment, Autoencoders & Variational Autoencoders, Generative Adversarial Networks (GANs), Model Quantization & Pruning, Production Deployment & MLOps`;

const FACULTY_TIMETABLE_SLOTS: TimetableSlot[] = [
  {
    id: 'slot-mon-1',
    day: 'Monday',
    time: '09:15 AM - 10:15 AM',
    durationMinutes: 60,
    courseCode: 'CS-605',
    courseTitle: 'Deep Learning',
    instructor: 'Dr. Vikram Rao',
    facultyId: 'FAC-101',
    room: 'LH-201',
    batch: 'Batch CS-A',
    type: 'Lecture',
    program: 'B.Tech CSE',
    semester: 6,
  },
  {
    id: 'slot-mon-2',
    day: 'Monday',
    time: '02:00 PM - 03:00 PM',
    durationMinutes: 60,
    courseCode: 'CS-605',
    courseTitle: 'Deep Learning',
    instructor: 'Dr. Vikram Rao',
    facultyId: 'FAC-101',
    room: 'LH-201',
    batch: 'Batch CS-A',
    type: 'Lecture',
    program: 'B.Tech CSE',
    semester: 6,
  },
  {
    id: 'slot-wed-1',
    day: 'Wednesday',
    time: '10:15 AM - 11:15 AM',
    durationMinutes: 60,
    courseCode: 'CS-605',
    courseTitle: 'Deep Learning',
    instructor: 'Dr. Vikram Rao',
    facultyId: 'FAC-101',
    room: 'LH-201',
    batch: 'Batch CS-A',
    type: 'Lecture',
    program: 'B.Tech CSE',
    semester: 6,
  },
  {
    id: 'slot-break',
    day: 'Monday',
    time: '01:00 PM - 02:00 PM',
    durationMinutes: 60,
    courseCode: 'BREAK',
    courseTitle: 'Lunch Break',
    instructor: 'Dr. Vikram Rao',
    facultyId: 'FAC-101',
    room: 'Campus',
    batch: 'All Batches',
    type: 'Break',
    program: 'B.Tech CSE',
    semester: 6,
  },
];

describe('parseStructuredSyllabusText', () => {
  it('starts adding topics right after ":" colon and uses unit numbers only when no unit name is given', () => {
    const result = parseStructuredSyllabusText(SAMPLE_CSV_SYLLABUS);

    // 6 topics in Unit 1 + 5 in Unit 2 + 5 in Unit 3 + 5 in Unit 4 = 21 topics
    assert.equal(result.topics.length, 21);
    assert.deepEqual(result.topics[0], {
      unit: 'Unit 1',
      topicName: 'Foundations & Neural Networks',
    });
    assert.deepEqual(result.topics[1], {
      unit: 'Unit 1',
      topicName: 'Introduction to Deep Learning',
    });
    assert.deepEqual(result.topics[6], {
      unit: 'Unit 2',
      topicName: 'Convolutional Neural Networks',
    });
    assert.deepEqual(result.topics[8], {
      unit: 'Unit 2',
      topicName: 'CNN Architectures (LeNet, AlexNet, VGG)',
    });
    assert.deepEqual(result.topics[20], {
      unit: 'Unit 4',
      topicName: 'Production Deployment & MLOps',
    });
  });

  it('preserves explicit unit names given before ":" or in quoted CSV columns and skips textbooks metadata', () => {
    const syllabus = `Subject: Operating Systems
Unit, Topics
Unit 1 - Process Management: Processes & Threads, CPU Scheduling, Deadlocks
"Unit 2: Memory Management", "Paging & Segmentation, Virtual Memory"
3: File Systems, Disk Scheduling
Textbooks:
Silberschatz Operating System Concepts`;

    const result = parseStructuredSyllabusText(syllabus);
    assert.equal(result.detectedSubject, 'Operating Systems');
    assert.deepEqual(result.topics, [
      { unit: 'Unit 1 - Process Management', topicName: 'Processes & Threads' },
      { unit: 'Unit 1 - Process Management', topicName: 'CPU Scheduling' },
      { unit: 'Unit 1 - Process Management', topicName: 'Deadlocks' },
      { unit: 'Unit 2: Memory Management', topicName: 'Paging & Segmentation' },
      { unit: 'Unit 2: Memory Management', topicName: 'Virtual Memory' },
      { unit: 'Unit 3', topicName: 'File Systems' },
      { unit: 'Unit 3', topicName: 'Disk Scheduling' },
    ]);
  });

  it('handles multi-line unit colon headings with bulleted/numbered topics and plain lists under Unit 1', () => {
    const multiLine = `Unit 1:
- Linear Regression
- Logistic Regression
Unit 2: Decision Trees, Random Forests`;

    assert.deepEqual(parseStructuredSyllabusText(multiLine).topics, [
      { unit: 'Unit 1', topicName: 'Linear Regression' },
      { unit: 'Unit 1', topicName: 'Logistic Regression' },
      { unit: 'Unit 2', topicName: 'Decision Trees' },
      { unit: 'Unit 2', topicName: 'Random Forests' },
    ]);

    const plainResult = parseStructuredSyllabusText(
      '1. linear regression\n2. logistic regression\n3. support vector machines'
    );
    assert.deepEqual(plainResult.topics, [
      { unit: 'Unit 1', topicName: 'Linear regression' },
      { unit: 'Unit 1', topicName: 'Logistic regression' },
      { unit: 'Unit 1', topicName: 'Support vector machines' },
    ]);
  });

  it('capitalizes the first letter of each detected topic while preserving acronyms', () => {
    const syllabus = `Unit 1: introduction to neural networks, backpropagation algorithm, CNN architectures`;
    const result = parseStructuredSyllabusText(syllabus);
    assert.deepEqual(result.topics, [
      { unit: 'Unit 1', topicName: 'Introduction to neural networks' },
      { unit: 'Unit 1', topicName: 'Backpropagation algorithm' },
      { unit: 'Unit 1', topicName: 'CNN architectures' },
    ]);
  });
});

describe('syllabus scheduling with faculty timetable slots', () => {
  it('maps parsed topics strictly onto faculty assigned weekdays and skips weekends, holidays, and occupied slots', () => {
    const parsed = parseStructuredSyllabusText(SAMPLE_CSV_SYLLABUS);
    const matched = getMatchingTimetableSlotsForSyllabus(FACULTY_TIMETABLE_SLOTS, {
      program: 'B.Tech CSE',
      semester: 6,
      subjectName: 'Deep Learning',
      courseCode: 'CS-605',
    });

    assert.equal(matched.matchLevel, 'subject');
    assert.equal(matched.slots.length, 3);

    // 2026-01-26 is Monday & Republic Day (Government Holiday) — must be skipped!
    // 2026-01-28 is Wednesday 10:15 AM - 11:15 AM — occupy it with an existing lecture plan to verify skipping!
    const existingPlans: LecturePlanItem[] = [
      {
        id: 'existing-1',
        date: '2026-01-28',
        timeSlot: '10:15 AM - 11:15 AM',
        topicName: 'Orientation',
        status: 'pending',
        facultyName: 'Dr. Vikram Rao',
        createdAt: '2026-01-20T00:00:00.000Z',
      },
    ];

    const scheduled = scheduleSyllabusTopics({
      topics: parsed.topics.slice(0, 4),
      timetableSlots: matched.slots,
      startDateIso: '2026-01-24', // Saturday
      existingPlans,
      skipOccupiedSlots: true,
      program: 'B.Tech CSE',
      semester: 6,
      subjectName: 'Deep Learning',
      courseCode: 'CS-605',
    });

    assert.deepEqual(scheduled.activeWeekdays, ['Monday', 'Wednesday']);
    assert.equal(scheduled.weeklyLecturesCount, 3);
    assert.deepEqual(scheduled.skippedHolidays, [
      {
        date: '2026-01-26',
        weekday: 'Monday',
        reason: 'Republic Day',
        type: 'holiday',
      },
    ]);
    assert.equal(scheduled.skippedOccupiedCount, 1);
    assert.equal(scheduled.scheduled.length, 4);

    // First available slot after Sat Jan 24, Sun Jan 25, Mon Jan 26 (Holiday), Wed Jan 28 (Occupied)
    // is Mon Feb 2 (2 lectures: 09:15 AM & 02:00 PM), Wed Feb 4 (10:15 AM), Mon Feb 9 (09:15 AM)
    assert.deepEqual(
      scheduled.scheduled.map((s) => `${s.date} ${s.weekday} ${s.timeSlot}`),
      [
        '2026-02-02 Monday 09:15 AM - 10:15 AM',
        '2026-02-02 Monday 02:00 PM - 03:00 PM',
        '2026-02-04 Wednesday 10:15 AM - 11:15 AM',
        '2026-02-09 Monday 09:15 AM - 10:15 AM',
      ]
    );
  });

  it('honors custom/legacy 90-minute non-lunch teaching slots assigned to a faculty', () => {
    const customSlots: TimetableSlot[] = [
      {
        id: 'slot-tue-90',
        day: 'Tuesday',
        time: '09:30 AM - 11:00 AM',
        durationMinutes: 90,
        courseCode: 'CS-701',
        courseTitle: 'Data Warehouse',
        instructor: 'Dr. Vikram Rao',
        room: 'LH-105',
        batch: 'Batch CS-A',
        type: 'Lecture',
        program: 'B.Tech CSE',
        semester: 7,
      },
    ];

    const matched = getMatchingTimetableSlotsForSyllabus(customSlots, {
      program: 'B.Tech CSE',
      semester: 7,
      subjectName: 'Data Warehouse',
    });
    assert.equal(matched.slots.length, 1);
    assert.equal(matched.matchLevel, 'subject');
  });
});
