export type ERPModuleId =
  | 'dashboard'
  | 'profile'
  | 'performance'
  | 'students'
  | 'faculty'
  | 'admissions'
  | 'academics'
  | 'lectureplan'
  | 'attendance'
  | 'timetable'
  | 'exams'
  | 'results'
  | 'finance'
  | 'library'
  | 'hostel'
  | 'hr'
  | 'documents'
  | 'userfiles'
  | 'reports'
  | 'notices'
  | 'settings';

export type UserRole = 'Admin' | 'Director' | 'Faculty' | 'Student';

export type ColorThemeId =
  | 'starline'
  | 'pink'
  | 'indigo'
  | 'emerald'
  | 'sapphire'
  | 'rose'
  | 'amber'
  | 'violet'
  | 'slate';

export interface ColorThemeOption {
  id: ColorThemeId;
  name: string;
  subtitle: string;
  primaryColor: string;
  accentColor: string;
  previewBg: string;
}

export type ApprovalStatus = 'pending' | 'approved' | 'rejected';

export type RequestableUserRole = 'Student' | 'Faculty' | 'Director';

export interface RoleApprovalRequest {
  id: string;
  uid: string;
  name: string;
  email: string;
  requestedRole: RequestableUserRole;
  department: string;
  designation: string;
  employeeId: string;
  status: ApprovalStatus;
  authProvider?: 'password' | 'google';
  createdAt: string;
  updatedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectedReason?: string;
}

export interface UserProfile {
  uid?: string;
  name: string;
  role: UserRole;
  approvalStatus?: ApprovalStatus;
  requestedRole?: RequestableUserRole;
  rejectedReason?: string;
  approvedBy?: string;
  approvedAt?: string;
  email: string;
  avatar: string;
  department: string;
  campus: string;
  unreadNotifications: number;
  idNumber?: string;
  phone?: string;
  isPhoneVerified?: boolean;
  alternateEmail?: string;
  designation?: string;
  program?: string;
  semester?: number;
  bloodGroup?: string;
  dob?: string;
  address?: string;
  city?: string;
  emergencyContactName?: string;
  emergencyContactPhone?: string;
  bio?: string;
  mustChangePassword?: boolean;
  registrationSource?: 'Manual' | 'Google Form';
  admissionId?: string;
  passwordChangedAt?: string;
}

export interface Student {
  id: string;
  enrollmentNo: string;
  name: string;
  email: string;
  avatar: string;
  department: string;
  program: string;
  semester: number;
  section: string;
  cgpa: number;
  attendancePct: number;
  feeStatus: 'Paid' | 'Partial' | 'Overdue';
  status: 'Active' | 'On Leave' | 'Graduated' | 'Suspended';
  mentor: string;
  phone: string;
  address?: string;
  city?: string;
  admissionYear: number;
  hostelRoom?: string;
  creditsEarned: number;
  registrationSource?: 'Manual' | 'Google Form';
  admissionId?: string;
}

export interface FacultyMember {
  id: string;
  employeeId: string;
  name: string;
  email: string;
  avatar: string;
  department: string;
  designation:
    | 'Director'
    | 'HOD'
    | 'Coordinator'
    | 'Professor'
    | 'Associate Professor'
    | 'Assistant Professor'
    | 'Department Chair'
    | 'Adjunct Fellow';
  specialization: string;
  coursesAssigned: string[];
  weeklyHours: number;
  publicationsCount: number;
  rating: number;
  status: 'Active' | 'Sabbatical' | 'Visiting';
  phone: string;
  officeRoom: string;
  joinedYear: number;
}

export interface AdmissionCandidate {
  id: string;
  applicationNo: string;
  candidateName: string;
  email: string;
  phone?: string;
  address?: string;
  city?: string;
  programApplied: string;
  department?: string;
  entranceScore: number;
  maxScore?: number;
  stage: 'Applied' | 'Reviewing' | 'Interview Scheduled' | 'Offered' | 'Enrolled' | 'Rejected';
  category?: 'General' | 'Merit Scholar' | 'International' | 'Sports Quota';
  appliedDate: string;
  submittedAt?: string;
  documentsVerified: boolean;
  assignedCounselor?: string;
  source?: 'Manual' | 'Google Form';
  googleFormResponseId?: string;
  enrollmentNo?: string;
  studentUid?: string;
  studentAccountProvisioned?: boolean;
  registrationEmailStatus?: 'Pending' | 'Sent' | 'Failed';
  registrationEmailSentAt?: string;
  registrationEmailError?: string;
}

export interface AdmissionFormFieldQuestionIds {
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  city?: string;
  coursePreferred?: string;
}

export interface AdmissionFormConfig {
  id: string;
  formId: string;
  title: string;
  responderUri: string;
  editUri: string;
  createdAt: string;
  updatedAt: string;
  createdByEmail?: string;
  lastSyncedAt?: string;
  totalSyncedResponses?: number;
  fieldQuestionIds: AdmissionFormFieldQuestionIds;
}

export interface AcademicCourse {
  id: string;
  code: string;
  title: string;
  department: string;
  level: 'Undergraduate' | 'Postgraduate' | 'Doctoral';
  credits: number;
  instructor: string;
  enrolledStudents: number;
  capacity: number;
  status: 'Active' | 'Elective' | 'Archived';
  syllabusProgressPct: number;
  prerequisites?: string[];
}

export interface AttendanceRecord {
  id: string;
  courseCode: string;
  courseTitle: string;
  instructor: string;
  facultyId?: string;
  date: string;
  timeSlot: string;
  hallNo: string;
  totalStudents: number;
  presentStudents: number;
  absentStudents: number;
  lateStudents: number;
  status: 'Completed' | 'In-Progress' | 'Scheduled' | 'Cancelled';
  topicCovered: string;
  department?: string;
}

export interface FacultyAttendanceRecord {
  id: string;
  facultyId: string;
  facultyName: string;
  employeeId: string;
  avatar: string;
  department: string;
  designation: string;
  date: string;
  status: 'Present' | 'In Lecture' | 'On Leave' | 'Late' | 'Absent';
  checkInTime?: string;
  checkOutTime?: string;
  assignedLecture?: string;
  lectureRoom?: string;
  leaveReason?: string;
}

export interface StudentAttendanceRecord {
  id: string;
  studentId?: string;
  studentName: string;
  enrollmentNo: string;
  avatar?: string;
  department: string;
  semester?: number;
  courseCode: string;
  courseTitle: string;
  date: string;
  timeSlot?: string;
  status: 'Present' | 'Absent' | 'Late';
  markedBy: 'Student' | 'Faculty' | 'Director';
  facultyName?: string;
  facultyId?: string;
  remarks?: string;
  timestamp?: number;
  source?: 'Manual' | 'QR';
  qrSessionId?: string;
  immutable?: boolean;
}

export interface QREligibleStudentSnapshot {
  studentId: string;
  enrollmentNo: string;
  studentName: string;
  email: string;
  department: string;
  program?: string;
  semester?: number;
  section?: string;
}

export interface QRAttendanceSession {
  id: string;
  timetableSlotId: string;
  facultyUid: string;
  facultyId: string;
  facultyName: string;
  facultyEmail: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  program?: string;
  semester?: number;
  batch: string;
  room: string;
  day: string;
  date: string; // YYYY-MM-DD
  scheduledTimeRange: string;
  scheduledStartTime: string; // HH:mm
  scheduledEndTime: string; // HH:mm
  openedAtMs: number;
  submissionDeadlineMs: number; // openedAtMs + 5 min
  expiresAtMs: number; // openedAtMs + 10 min
  closedAtMs?: number;
  status: 'accepting' | 'submission_closed' | 'closed';
  autoAbsentsFinalized: boolean;
  eligibleStudents: QREligibleStudentSnapshot[];
  eligibleCount: number;
  presentCount: number;
  absentCount: number;
  isDemo?: boolean;
  createdAt: string;
  updatedAt?: string;
}

export interface QRAttendanceRecord {
  id: string; // Deterministic: `${sessionId}__${studentId}`
  sessionId: string;
  timetableSlotId: string;
  studentId: string;
  studentUid?: string;
  enrollmentNo: string;
  studentName: string;
  studentEmail: string;
  facultyId: string;
  facultyUid: string;
  facultyName: string;
  department: string;
  courseCode: string;
  courseTitle: string;
  lectureLabel: string;
  program?: string;
  semester?: number;
  batch: string;
  room: string;
  date: string;
  timeSlot: string;
  status: 'Present' | 'Absent';
  markedMethod: 'QR_SCAN' | 'AUTO_ABSENT_TIMEOUT';
  serverTimestampMs: number;
  markedAtIso: string;
  tokenWindowIndex?: number;
  verificationSignature: string;
  immutable: true;
}

export interface QRAttendanceAuditLog {
  id: string;
  sessionId: string;
  action:
    | 'SESSION_CREATED'
    | 'STUDENT_MARKED_PRESENT'
    | 'STUDENT_AUTO_MARKED_ABSENT'
    | 'DUPLICATE_SCAN_BLOCKED'
    | 'INVALID_OR_EXPIRED_TOKEN_BLOCKED'
    | 'DEADLINE_EXPIRED_BLOCKED'
    | 'UNAUTHORIZED_ATTEMPT_BLOCKED'
    | 'SESSION_CLOSED';
  actorUid: string;
  actorRole: UserRole;
  actorName: string;
  actorEmail?: string;
  targetStudentId?: string;
  targetEnrollmentNo?: string;
  courseCode: string;
  courseTitle: string;
  department: string;
  date: string;
  details: string;
  serverTimestampMs: number;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  recipientRole?: UserRole | 'All';
  recipientId?: string;
  title: string;
  desc: string;
  time: string;
  timestamp: number;
  createdAt?: string;
  read: boolean;
  type?: 'attendance' | 'academic' | 'exam' | 'fee' | 'general' | 'warning' | 'substitute' | 'role_request';
  metadata?: {
    courseCode?: string;
    courseTitle?: string;
    date?: string;
    status?: 'Present' | 'Absent' | 'Late' | 'Missed' | 'Covered' | 'Cover Requested';
    markedBy?: string;
    studentName?: string;
    requestUid?: string;
    requestedRole?: RequestableUserRole;
    applicantName?: string;
    applicantEmail?: string;
    department?: string;
    designation?: string;
    employeeId?: string;
    requestStatus?: ApprovalStatus;
    reviewedBy?: string;
    reviewedAt?: string;
    rejectedReason?: string;
    authProvider?: 'password' | 'google';
    createdAt?: string;
  };
}

export interface TimetableSlot {
  id: string;
  day: 'Monday' | 'Tuesday' | 'Wednesday' | 'Thursday' | 'Friday' | 'Saturday';
  time: string;
  courseCode: string;
  courseTitle: string;
  instructor: string;
  facultyId?: string; // Unique Faculty ID e.g. "FAC-2024-084"
  facultyEmail?: string;
  room: string;
  batch: string;
  department?: string;
  program?: string;
  semester?: number;
  type: 'Lecture' | 'Lab' | 'Tutorial' | 'Seminar' | 'Break';
  startTime?: string; // 24-hr format like "09:00"
  endTime?: string;   // 24-hr format like "10:30"
  durationMinutes?: number;
  colorTheme?: string; // e.g. 'pastel-blue', 'pastel-yellow', 'pastel-peach', 'pastel-teal', 'pastel-pink', 'pastel-purple', 'pastel-amber', 'pastel-slate'
  notes?: string;
}

export interface ExamRecord {
  id: string;
  examCode: string;
  courseCode: string;
  courseTitle: string;
  examType: 'Mid-Term Exam' | 'End-Semester Theory' | 'Practical Viva' | 'Supplementary';
  date: string;
  time: string;
  durationMinutes: number;
  venue: string;
  totalRegistered: number;
  chiefInvigilator: string;
  hallTicketStatus: 'Released' | 'Pending Approval' | 'Closed';
  semester?: number;
}

export interface ResultRecord {
  id: string;
  studentId: string;
  studentName: string;
  enrollmentNo: string;
  department: string;
  semester: number;
  sgpa: number;
  cgpa: number;
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
  backlogs: number;
  creditsCompleted: number;
  status: 'Published' | 'Under Moderation' | 'Withheld';
  rank: number;
}

export interface FinancialTransaction {
  id: string;
  invoiceNo: string;
  studentName: string;
  enrollmentNo: string;
  semester?: number;
  category: 'Tuition Fee' | 'Hostel Fee' | 'Laboratory & Library' | 'Examination Fee' | 'Scholarship Grant';
  amount: number;
  paymentMethod: 'Stripe Gateway' | 'Bank Wire' | 'Campus SmartCard' | 'Scholarship Deduction';
  date: string;
  status: 'Settled' | 'Processing' | 'Failed' | 'Refunded';
}

export interface LibraryItem {
  id: string;
  isbn: string;
  title: string;
  author: string;
  category: 'Computer Science' | 'Data Science & AI' | 'Electronics' | 'Mathematics' | 'Business & Tech' | 'Journals';
  totalCopies: number;
  availableCopies: number;
  location: string;
  eBookAvailable: boolean;
  timesIssued: number;
}

export interface HostelOccupancy {
  block: string;
  roomNo: string;
  type: 'Single Deluxe' | 'Double Sharing' | 'Triple AC';
  capacity: number;
  occupied: number;
  warden: string;
  maintenanceStatus: 'Clean & Operational' | 'Maintenance Required' | 'Scheduled Painting';
  studentsAssigned: string[];
}

export interface HREmployee {
  id: string;
  empId: string;
  name: string;
  role: string;
  department: string;
  payrollAmount: number;
  leaveBalance: number;
  status: 'On Duty' | 'On Leave' | 'Official Travel';
  performanceRating: number;
  nextReviewDate: string;
}

export interface UserUploadedFile {
  id: string;
  name: string;
  title?: string;
  fileType: string;
  sizeBytes: number;
  dataUrl: string;
  uploadedByUid: string;
  uploaderName: string;
  uploaderEmail: string;
  uploaderRole?: UserRole;
  uploadedAt: string;
  category: string;
}

export type AcademicDocumentFieldType =
  | 'Assignment'
  | 'Syllabus'
  | 'Notes'
  | 'Sessional'
  | 'Year Plan'
  | 'Lab Manual'
  | 'Question Bank'
  | 'Reference Material';

export type StudentIssuedDocumentType =
  | 'Admit Card'
  | 'Registration Form'
  | 'Official Transcript'
  | 'Degree Certificate'
  | 'NOC / Migration'
  | 'Bonafide Letter';

export type FacultyIssuedDocumentType =
  | 'Salary Notice'
  | 'Feedback Form'
  | 'Empty Registration Form'
  | 'Complaint Form'
  | 'Accreditation Dossier'
  | 'Official Notice / Form';

export type OfficialDocumentType =
  | StudentIssuedDocumentType
  | FacultyIssuedDocumentType;

export interface DocumentRecord {
  id: string;
  title: string;
  type: OfficialDocumentType | AcademicDocumentFieldType;
  categoryGroup?: 'official' | 'academic';
  requester: string;
  issuedDate: string;
  verifiedBy: string;
  digitalSealHash: string;
  status: 'Issued & Blockchain Verified' | 'Pending Dean Signature' | 'Draft' | 'Published' | 'Active';
  targetAudience?: 'All Students' | 'Specific Student' | 'All Faculty' | 'Specific Faculty';
  targetRecipientUid?: string;
  targetRecipientId?: string;
  targetRecipientEmail?: string;
  issuedByRole?: UserRole;
  issuedByName?: string;
  subjectCode?: string;
  subjectName?: string;
  department?: string;
  semester?: string;
  dueDate?: string;
  academicYear?: string;
  description?: string;
  fileSizeBytes?: number;
  fileType?: string;
  fileDataUrl?: string;
  fileName?: string;
  uploadedByUid?: string;
  uploadedByRole?: UserRole;
  facultyId?: string;
  facultyName?: string;
}

export interface AnnouncementItem {
  id: string;
  title: string;
  category: 'Academic' | 'Administrative' | 'Campus Life' | 'Examination' | 'Placement';
  priority: 'High' | 'Normal' | 'Urgent';
  date: string;
  author: string;
  snippet: string;
  readCount: number;
  targetAudience?: 'All Campus' | 'All Faculty' | 'Students Only' | 'Specific Faculty';
  assignedFacultyId?: string;
  assignedFacultyName?: string;
}

export interface MetricCardData {
  title: string;
  value: string | number;
  changePct: number;
  trend: 'up' | 'down' | 'neutral';
  subtext: string;
  iconName: string;
  gradient: string;
}

export interface AcademicInsight {
  id: string;
  type: 'warning' | 'opportunity' | 'achievement' | 'alert';
  title: string;
  description: string;
  impactScore: number;
  recommendedAction: string;
  department: string;
  timestamp: string;
}

export interface StudentAssignment {
  id: string;
  courseCode: string;
  courseTitle: string;
  title: string;
  dueDate: string;
  submittedDate?: string;
  status: 'Submitted' | 'Graded' | 'Pending' | 'Overdue';
  score?: number;
  maxScore: number;
  feedback?: string;
  weightagePct: number;
}

export interface StudentSubjectPerformance {
  courseCode: string;
  courseTitle: string;
  credits: number;
  instructor: string;
  internalMarks: number; // out of 30
  midTermMarks: number;  // out of 30
  endTermMarks: number;  // out of 40
  totalScore: number;    // out of 100
  classAverage: number;
  highestScore: number;
  grade: 'A+' | 'A' | 'B+' | 'B' | 'C' | 'F';
  gpaEquivalent: number;
  attendancePct: number;
  isWeakSubject: boolean;
  improvementSuggestion?: string;
}

export interface PerformanceAlertItem {
  id: string;
  type: 'low_attendance' | 'declining_grades' | 'weak_subject' | 'academic_excellence';
  severity: 'critical' | 'warning' | 'info' | 'success';
  title: string;
  message: string;
  metricLabel: string;
  metricValue: string;
  recommendation: string;
  date: string;
}

export interface SemesterProgressDataPoint {
  semesterNumber: number;
  semesterLabel: string;
  sgpa: number;
  cgpa: number;
  creditsEarned: number;
  attendancePct: number;
  totalMarksPct: number;
  rank: number;
  status: 'Completed' | 'Current' | 'Upcoming';
}

export type LecturePlanStatus = 'pending' | 'completed' | 'missed';
export type LectureSubstituteStatus = 'none' | 'requested' | 'accepted';

export interface LecturePlanItem {
  id: string;
  serialNo?: number;
  date: string; // YYYY-MM-DD
  timeSlot?: string; // e.g., "09:00 AM - 10:30 AM"
  topicName: string;
  unit?: string;
  program?: string;
  courseCode?: string;
  courseTitle?: string;
  semester?: number;
  department?: string;
  status: LecturePlanStatus;
  missedReason?: string;
  missedReportedAt?: string;
  completedAt?: string;
  facultyUid?: string;
  facultyName: string;
  facultyEmail?: string;
  // Lecture Cover / Substitute Request & Acknowledgement Flow
  substituteStatus?: LectureSubstituteStatus;
  substituteRequestedAt?: string;
  substituteReason?: string;
  substituteFacultyUid?: string;
  substituteFacultyId?: string;
  substituteFacultyName?: string;
  substituteFacultyEmail?: string;
  substituteAcceptedAt?: string;
  substituteAcknowledged?: boolean;
  substituteAcknowledgedAt?: string;
  // Actual Faculty Who Took / Delivered the Lecture (for Admin Ledger)
  takenByFacultyUid?: string;
  takenByFacultyName?: string;
  takenByFacultyEmail?: string;
  createdAt: string;
  updatedAt?: string;
}

