import { UserProfile, UserRole } from '../types';
import { SKETCH_ADMIN, SKETCH_FACULTY, SKETCH_STUDENT } from '../utils/sketchAvatars';

export const loginProfiles: Record<UserRole, UserProfile> = {
  Admin: {
    name: 'University Administrator',
    role: 'Admin',
    email: 'admin@university.edu',
    avatar: SKETCH_ADMIN,
    department: 'University Governance & Administration',
    campus: 'Main Tech Campus',
    unreadNotifications: 3,
    idNumber: 'ADM-2026-001',
  },
  Director: {
    name: 'Dr. Academic Director',
    role: 'Director',
    email: 'director@university.edu',
    avatar: SKETCH_FACULTY,
    department: 'Academic Directorate & Faculty Affairs',
    campus: 'Main Tech Campus',
    unreadNotifications: 3,
    idNumber: 'DIR-2026-001',
    designation: 'Director',
  },
  Faculty: {
    name: 'Prof. Marcus Vance',
    role: 'Faculty',
    email: 'm.vance@university.edu',
    avatar: SKETCH_FACULTY,
    department: 'Computer Science & AI',
    campus: 'North Campus',
    unreadNotifications: 2,
    idNumber: 'FAC-CS-104',
  },
  Student: {
    name: 'Aria Chen',
    role: 'Student',
    email: 'aria.chen@student.university.edu',
    avatar: SKETCH_STUDENT,
    department: 'B.Tech Computer Science (Year 3)',
    campus: 'North Campus',
    unreadNotifications: 1,
    idNumber: 'STU-2024-CS-084',
  },
};
