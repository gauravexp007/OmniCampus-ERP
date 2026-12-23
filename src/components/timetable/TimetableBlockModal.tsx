import React, { useState, useEffect, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  MapPin,
  User,
  GraduationCap,
  Trash2,
  AlertTriangle,
  Palette,
  Check,
  BookOpen,
  Lock,
} from 'lucide-react';
import { TimetableSlot, FacultyMember } from '../../types';
import { RightSideModal } from '../common/RightSideModal';
import {
  TimetableDay,
  TIMETABLE_DAYS,
  PASTEL_PALETTES,
  CLASS_DAY_START_MIN,
  CLASS_HOURS_LABEL,
  formatMinutesToTime,
  parseSingleTimeString,
  overlapsLunchBreak,
  isWithinClassHours,
  LUNCH_BREAK_LABEL,
  TIMETABLE_PROGRAMS,
  TIMETABLE_SEMESTERS,
  inferSlotProgramAndSemester,
  getSubjectsForProgramSemester,
  isValidTimetableDuration,
  normalizeTimetableDuration,
} from './TimetableTypes';
import { InteractiveClockPicker } from './InteractiveClockPicker';
import { FacultySearchSelector } from '../common/FacultySearchSelector';

interface TimetableBlockModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSave: (slot: Omit<TimetableSlot, 'id'> & { id?: string }) => void;
  onDelete?: (id: string) => void;
  initialSlot?: Partial<TimetableSlot> | null;
  allSlots: TimetableSlot[];
  facultyList: FacultyMember[];
}

export const TimetableBlockModal: React.FC<TimetableBlockModalProps> = ({
  isOpen,
  onClose,
  onSave,
  onDelete,
  initialSlot,
  allSlots,
  facultyList,
}) => {
  const isEditing = Boolean(initialSlot?.id);

  const [day, setDay] = useState<TimetableDay>((initialSlot?.day as TimetableDay) || 'Monday');
  const [courseCode, setCourseCode] = useState<string>(initialSlot?.courseCode || '');
  const [courseTitle, setCourseTitle] = useState<string>(initialSlot?.courseTitle || '');
  const [selectedFacultyId, setSelectedFacultyId] = useState<string>(
    initialSlot?.facultyId || (facultyList[0]?.employeeId || '')
  );
  const [instructor, setInstructor] = useState<string>(
    initialSlot?.instructor || (facultyList[0]?.name || 'Faculty Member')
  );
  const initialCourseMeta = inferSlotProgramAndSemester(initialSlot);
  const [room, setRoom] = useState<string>(initialSlot?.room || 'Hall 101');
  const [program, setProgram] = useState<string>(initialCourseMeta.program);
  const [semester, setSemester] = useState<number>(initialCourseMeta.semester);
  const [isCustomSubject, setIsCustomSubject] = useState<boolean>(false);
  const [type, setType] = useState<TimetableSlot['type']>(initialSlot?.type || 'Lecture');
  const [colorTheme, setColorTheme] = useState<string>(initialSlot?.colorTheme || 'pastel-blue');
  const [durationMinutes, setDurationMinutes] = useState<number>(
    normalizeTimetableDuration(initialSlot?.durationMinutes)
  );

  // Semester-filtered subjects list according to selected Semester & Course/Program
  const semesterSubjects = useMemo(
    () => getSubjectsForProgramSemester(semester, program),
    [semester, program]
  );

  // Time in minutes from midnight
  const [startTimeMinutes, setStartTimeMinutes] = useState<number>(() => {
    if (initialSlot?.startTime) {
      return parseSingleTimeString(initialSlot.startTime);
    }
    if (initialSlot?.time) {
      const parts = initialSlot.time.split('-');
      if (parts[0]) return parseSingleTimeString(parts[0]);
    }
    return CLASS_DAY_START_MIN; // 09:15 AM default
  });

  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  // When initialSlot or facultyList updates
  useEffect(() => {
    if (initialSlot) {
      setDay((initialSlot.day as TimetableDay) || 'Monday');
      setCourseCode(initialSlot.courseCode || '');
      setCourseTitle(initialSlot.courseTitle || '');
      setRoom(initialSlot.room || 'Hall 101');
      const inferred = inferSlotProgramAndSemester(initialSlot);
      setProgram(inferred.program);
      setSemester(inferred.semester);
      const subjectsForSlot = getSubjectsForProgramSemester(inferred.semester, inferred.program);
      const hasExistingTitle = Boolean(initialSlot.courseTitle?.trim());
      const matchesCatalog = subjectsForSlot.some(
        (s) =>
          s.name.toLowerCase() === (initialSlot.courseTitle || '').trim().toLowerCase() ||
          s.code.toLowerCase() === (initialSlot.courseCode || '').trim().toLowerCase()
      );
      setIsCustomSubject(hasExistingTitle && !matchesCatalog);
      setType(initialSlot.type || 'Lecture');
      setColorTheme(initialSlot.colorTheme || 'pastel-blue');
      setDurationMinutes(normalizeTimetableDuration(initialSlot.durationMinutes));

      // Match faculty
      if (initialSlot.facultyId) {
        setSelectedFacultyId(initialSlot.facultyId);
        setInstructor(initialSlot.instructor || '');
      } else if (initialSlot.instructor) {
        const matched = facultyList.find(
          (f) => f.name.toLowerCase() === initialSlot.instructor?.toLowerCase()
        );
        if (matched) {
          setSelectedFacultyId(matched.employeeId);
          setInstructor(matched.name);
        } else {
          setInstructor(initialSlot.instructor);
        }
      }

      if (initialSlot.startTime) {
        setStartTimeMinutes(parseSingleTimeString(initialSlot.startTime));
      } else if (initialSlot.time) {
        const parts = initialSlot.time.split('-');
        if (parts[0]) setStartTimeMinutes(parseSingleTimeString(parts[0]));
      }
    } else if (facultyList.length > 0 && !selectedFacultyId) {
      setSelectedFacultyId(facultyList[0].employeeId);
      setInstructor(facultyList[0].name);
    }
  }, [initialSlot, facultyList]);

  // Derived formatted times
  const endTimeMinutes = startTimeMinutes + durationMinutes;
  const startTimeDisplay = formatMinutesToTime(startTimeMinutes);
  const endTimeDisplay = formatMinutesToTime(endTimeMinutes);
  const fullTimeDisplay = `${startTimeDisplay} - ${endTimeDisplay}`;

  // Handle faculty selection change
  const handleFacultyChange = (empId: string) => {
    setSelectedFacultyId(empId);
    const fac = facultyList.find((f) => f.employeeId === empId);
    if (fac) {
      setInstructor(fac.name);
    }
  };

  // Real-time conflict check
  const conflictingSlot = allSlots.find((s) => {
    if (initialSlot?.id && s.id === initialSlot.id) return false;
    if (s.day !== day) return false;

    const parts = s.time.split('-');
    const sStart = parts[0] ? parseSingleTimeString(parts[0]) : 9 * 60;
    const sEnd = parts[1] ? parseSingleTimeString(parts[1]) : sStart + (s.durationMinutes || 90);

    const overlaps = Math.max(startTimeMinutes, sStart) < Math.min(endTimeMinutes, sEnd);
    if (!overlaps) return false;

    const sameFaculty =
      (selectedFacultyId && s.facultyId && selectedFacultyId === s.facultyId) ||
      (instructor && s.instructor && instructor.trim().toLowerCase() === s.instructor.trim().toLowerCase());

    const sameRoom = room && s.room && room.trim().toLowerCase() === s.room.trim().toLowerCase();

    return sameFaculty || sameRoom;
  });

  // Mandatory Lunch Break overlap validation (01:00 PM - 02:00 PM strictly blocked)
  const isLunchBreakConflict = overlapsLunchBreak(startTimeMinutes, endTimeMinutes);
  // Official Class Hours validation (strictly 09:15 AM - 04:45 PM)
  const isOutsideClassHours = !isWithinClassHours(startTimeMinutes, endTimeMinutes);
  // Strict Duration validation (only 1 hour or 2 hours allowed)
  const isInvalidDuration = !isValidTimetableDuration(durationMinutes);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!courseTitle.trim()) return;
    if (isLunchBreakConflict || isOutsideClassHours || isInvalidDuration) return;

    const matchedFaculty = facultyList.find((f) => f.employeeId === selectedFacultyId);

    const cleanProgram = program.trim() || 'B.Tech CSE';
    const cleanSemester = Math.min(8, Math.max(1, Number(semester) || 1));

    onSave({
      id: initialSlot?.id,
      day,
      time: fullTimeDisplay,
      startTime: startTimeDisplay,
      endTime: endTimeDisplay,
      durationMinutes,
      courseCode: courseCode.trim().toUpperCase() || 'CRS-101',
      courseTitle: courseTitle.trim(),
      facultyId: selectedFacultyId || matchedFaculty?.employeeId || '',
      facultyEmail: matchedFaculty?.email || '',
      instructor: instructor.trim() || matchedFaculty?.name || 'Faculty Member',
      room: room.trim() || 'Room 101',
      program: cleanProgram,
      semester: cleanSemester,
      batch: `${cleanProgram} · Sem ${cleanSemester}`,
      type,
      colorTheme,
    });
    onClose();
  };

  if (!isOpen) return null;

  return (
    <RightSideModal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClass="max-w-2xl"
      panelClassName="bg-white dark:bg-[#2b2b2b] rounded-3xl border border-slate-200 dark:border-[#525252] shadow-2xl p-5 sm:p-7 space-y-5 text-slate-900 dark:text-white"
    >
        {/* Modal Top Header */}
        <div className="flex items-center justify-between pb-3.5 border-b border-slate-200/80 dark:border-[#404040]">
          <div>
            <h3 className="text-lg font-black tracking-tight">
              {isEditing ? 'Edit Schedule Period' : 'Add Schedule Period'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-2xl text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#3d3d3d] transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Clean, Simple Form with Bigger Fields */}
        <form onSubmit={handleSubmit} className="space-y-4.5">
          {/* Day of Week - Clean Large Tabs */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
              Day of Week
            </label>
            <div className="grid grid-cols-5 gap-1.5 sm:gap-2">
              {TIMETABLE_DAYS.map((d) => (
                <button
                  key={d}
                  type="button"
                  onClick={() => setDay(d)}
                  className={`py-2.5 px-2 rounded-2xl text-xs font-extrabold transition-all cursor-pointer text-center border ${
                    day === d
                      ? 'bg-brand text-white border-brand shadow-xs scale-102'
                      : 'bg-slate-50 dark:bg-[#353535] text-slate-700 dark:text-slate-300 border-slate-200 dark:border-[#525252] hover:bg-slate-100'
                  }`}
                >
                  <span className="hidden sm:inline">{d}</span>
                  <span className="sm:hidden">{d.slice(0, 3)}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Course / Program & Semester Selection (Filters Subject Dropdown Below) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                <GraduationCap className="w-3.5 h-3.5 text-slate-400" />
                <span>Course / Program</span>
              </label>
              <select
                value={TIMETABLE_PROGRAMS.includes(program) ? program : 'CUSTOM'}
                onChange={(e) => {
                  if (e.target.value !== 'CUSTOM') {
                    const nextProg = e.target.value;
                    setProgram(nextProg);
                    const nextSubs = getSubjectsForProgramSemester(semester, nextProg);
                    if (!isCustomSubject && !nextSubs.some((s) => s.name === courseTitle)) {
                      setCourseTitle('');
                      setCourseCode('');
                    }
                  }
                }}
                className="w-full py-3 px-3.5 text-xs font-bold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand"
              >
                {!TIMETABLE_PROGRAMS.includes(program) && (
                  <option value="CUSTOM">{program}</option>
                )}
                {TIMETABLE_PROGRAMS.map((prog) => (
                  <option key={prog} value={prog}>
                    {prog}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                <BookOpen className="w-3.5 h-3.5 text-slate-400" />
                <span>Semester</span>
              </label>
              <select
                value={semester}
                onChange={(e) => {
                  const nextSem = Number(e.target.value);
                  setSemester(nextSem);
                  const nextSubs = getSubjectsForProgramSemester(nextSem, program);
                  if (!isCustomSubject && !nextSubs.some((s) => s.name === courseTitle)) {
                    setCourseTitle('');
                    setCourseCode('');
                  }
                }}
                className="w-full py-3 px-3.5 text-xs font-bold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand"
              >
                {TIMETABLE_SEMESTERS.map((sem) => (
                  <option key={sem} value={sem}>
                    Semester {sem}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Subject Dropdown (According to Selected Semester) & Course Code */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="sm:col-span-2 space-y-2">
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Subject (Semester {semester}) *
              </label>
              <select
                required={!isCustomSubject}
                value={
                  isCustomSubject
                    ? '__CUSTOM__'
                    : semesterSubjects.find(
                        (s) => s.name.toLowerCase() === courseTitle.trim().toLowerCase()
                      )?.name || ''
                }
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '__CUSTOM__') {
                    setIsCustomSubject(true);
                    return;
                  }
                  setIsCustomSubject(false);
                  const matched = semesterSubjects.find((s) => s.name === val);
                  if (matched) {
                    setCourseTitle(matched.name);
                    setCourseCode(matched.code);
                    if (matched.defaultType) {
                      setType(matched.defaultType);
                      if (matched.defaultType === 'Lab') setColorTheme('pastel-teal');
                      else if (matched.defaultType === 'Seminar') setColorTheme('pastel-pink');
                      else setColorTheme('pastel-blue');
                    }
                  } else {
                    setCourseTitle('');
                    setCourseCode('');
                  }
                }}
                className="w-full py-3 px-4 text-sm font-bold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand shadow-2xs"
              >
                <option value="">Select Subject for Semester {semester}...</option>
                {semesterSubjects.map((sub) => (
                  <option key={sub.code} value={sub.name}>
                    {sub.code} — {sub.name}
                  </option>
                ))}
                <option value="__CUSTOM__">+ Custom / Other Subject...</option>
              </select>

              {isCustomSubject && (
                <input
                  type="text"
                  required
                  placeholder="Enter custom subject title..."
                  value={courseTitle}
                  onChange={(e) => setCourseTitle(e.target.value)}
                  className="w-full py-2.5 px-4 text-sm font-semibold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand shadow-2xs"
                />
              )}
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Course Code
              </label>
              <input
                type="text"
                placeholder="e.g. CS-601"
                value={courseCode}
                onChange={(e) => setCourseCode(e.target.value)}
                className="w-full py-3 px-4 text-sm font-mono font-bold uppercase bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand shadow-2xs"
              />
            </div>
          </div>

          {/* Assigned Faculty - Unique ID Dropdown (Admin Only Assigns) */}
          <div className="p-4 rounded-3xl bg-slate-50/90 dark:bg-[#333333] border border-slate-200 dark:border-[#4d4d4d] space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-extrabold uppercase tracking-wider text-slate-700 dark:text-slate-200 flex items-center gap-1.5">
                <User className="w-4 h-4 text-brand" />
                <span>Assign to Faculty Member</span>
              </label>
              {selectedFacultyId && (
                <span className="font-mono text-[10px] font-black px-2 py-0.5 rounded-md bg-indigo-50 dark:bg-indigo-950/70 text-indigo-700 dark:text-indigo-300 border border-indigo-200 dark:border-indigo-800 shadow-2xs">
                  {selectedFacultyId}
                </span>
              )}
            </div>

            <FacultySearchSelector
              facultyList={facultyList}
              selectedFacultyId={selectedFacultyId}
              onSelectFaculty={(fac) => {
                if (fac) {
                  setSelectedFacultyId(fac.employeeId);
                  setInstructor(fac.name);
                }
              }}
              placeholder="Search faculty by name or ID..."
              size="md"
            />
          </div>

          {/* Interactive Clock Time Picker */}
          <div>
            <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
              Select Time & Duration (1 Hour or 2 Hours Only)
            </label>
            <InteractiveClockPicker
              startTimeMinutes={startTimeMinutes}
              durationMinutes={durationMinutes}
              onChangeStartTime={(min) => setStartTimeMinutes(min)}
              onChangeDuration={(dur) => setDurationMinutes(normalizeTimetableDuration(dur))}
            />
          </div>

          {/* Session Type & Room */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5">
                Session Type
              </label>
              <select
                value={type}
                onChange={(e) => {
                  const newType = e.target.value as TimetableSlot['type'];
                  setType(newType);
                  if (newType === 'Lecture') setColorTheme('pastel-blue');
                  else if (newType === 'Lab') setColorTheme('pastel-teal');
                  else if (newType === 'Seminar') setColorTheme('pastel-pink');
                  else if (newType === 'Tutorial') setColorTheme('pastel-yellow');
                  else if (newType === 'Break') setColorTheme('pastel-peach');
                }}
                className="w-full py-3 px-3.5 text-xs font-bold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand"
              >
                <option value="Lecture">Lecture (Theory)</option>
                <option value="Lab">Laboratory (Practical)</option>
                <option value="Tutorial">Tutorial</option>
                <option value="Seminar">Seminar</option>
                <option value="Break">Campus Recess</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 mb-1.5 flex items-center gap-1">
                <MapPin className="w-3.5 h-3.5 text-slate-400" />
                <span>Room / Venue</span>
              </label>
              <input
                type="text"
                placeholder="e.g. Hall 301"
                value={room}
                onChange={(e) => setRoom(e.target.value)}
                className="w-full py-3 px-3.5 text-xs font-semibold bg-slate-50 dark:bg-[#383838] border border-slate-200 dark:border-[#525252] rounded-2xl text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-brand"
              />
            </div>
          </div>

          {/* Soft Pastel Color Palette */}
          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-300 flex items-center gap-1.5">
                <Palette className="w-3.5 h-3.5 text-brand" />
                <span>Soft Pastel Color Theme</span>
              </label>
              <span className="text-xs font-bold text-slate-400">
                {PASTEL_PALETTES[colorTheme]?.name || 'Pastel'}
              </span>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap p-3 rounded-2xl bg-slate-50 dark:bg-[#353535] border border-slate-200/80 dark:border-[#444444]">
              {Object.values(PASTEL_PALETTES).map((pal) => (
                <button
                  key={pal.id}
                  type="button"
                  title={pal.name}
                  onClick={() => setColorTheme(pal.id)}
                  style={{ backgroundColor: pal.previewColor }}
                  className={`w-8 h-8 rounded-full transition-transform cursor-pointer flex items-center justify-center border ${
                    colorTheme === pal.id
                      ? 'scale-115 ring-3 ring-slate-800 dark:ring-white border-transparent shadow-sm'
                      : 'border-slate-300/80 dark:border-slate-600 hover:scale-105'
                  }`}
                >
                  {colorTheme === pal.id && <Check className="w-4 h-4 text-slate-800" />}
                </button>
              ))}
            </div>
          </div>

          {/* Mandatory Lunch Break Restriction Alert (Blocking) */}
          {isLunchBreakConflict && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-700 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-100">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Lunch Break Slot Restricted ({LUNCH_BREAK_LABEL})</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-200 mt-0.5 leading-relaxed">
                  No lecture or session can be assigned between 1:00 PM and 2:00 PM. Please select a morning slot ending by 1:00 PM or an afternoon slot starting at or after 2:00 PM.
                </p>
              </div>
            </div>
          )}

          {/* Class Hours Restriction Alert (Blocking) */}
          {isOutsideClassHours && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-700 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-100">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Outside Class Hours ({CLASS_HOURS_LABEL})</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-200 mt-0.5 leading-relaxed">
                  Classes can only be scheduled starting at or after 09:15 AM and ending by 04:45 PM.
                </p>
              </div>
            </div>
          )}

          {/* Duration Restriction Alert (Blocking) */}
          {isInvalidDuration && (
            <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border-2 border-rose-300 dark:border-rose-700 flex items-start gap-2.5 text-xs text-rose-900 dark:text-rose-100">
              <Lock className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-extrabold">Duration Restricted to 1 Hour or 2 Hours</p>
                <p className="text-[11px] text-rose-700 dark:text-rose-200 mt-0.5 leading-relaxed">
                  Lectures in the timetable can only be 1 hour (60 mins) or 2 hours (120 mins).
                </p>
              </div>
            </div>
          )}

          {/* Clash Notice if any */}
          {conflictingSlot && (
            <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 flex items-start gap-2.5 text-xs text-amber-900 dark:text-amber-200">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-bold">Schedule Overlap Alert</p>
                <p className="text-[11px] text-amber-700 dark:text-amber-300 mt-0.5">
                  Overlaps with &quot;{conflictingSlot.courseCode}&quot; ({conflictingSlot.time}) for {conflictingSlot.instructor}.
                </p>
              </div>
            </div>
          )}

          {/* Bottom Action Buttons */}
          <div className="pt-3 border-t border-slate-100 dark:border-[#404040] flex items-center justify-between">
            {isEditing && onDelete ? (
              showDeleteConfirm ? (
                <div className="flex items-center gap-2">
                  <span className="text-xs text-rose-500 font-bold">Confirm delete?</span>
                  <button
                    type="button"
                    onClick={() => {
                      if (initialSlot?.id) onDelete(initialSlot.id);
                      onClose();
                    }}
                    className="px-3 py-1.5 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-xl cursor-pointer"
                  >
                    Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowDeleteConfirm(false)}
                    className="px-2.5 py-1.5 text-xs text-slate-500 hover:text-slate-800"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowDeleteConfirm(true)}
                  className="flex items-center gap-1.5 text-xs font-bold text-rose-500 hover:text-rose-700 cursor-pointer p-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30"
                >
                  <Trash2 className="w-4 h-4" />
                  <span>Remove Period</span>
                </button>
              )
            ) : (
              <div />
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-2.5 rounded-2xl border border-slate-200 dark:border-[#525252] text-slate-700 dark:text-slate-300 text-xs font-bold hover:bg-slate-50 dark:hover:bg-[#383838] transition-colors cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={isLunchBreakConflict || isOutsideClassHours || isInvalidDuration}
                className="px-6 py-2.5 rounded-2xl bg-brand hover:bg-brand-hover disabled:opacity-45 disabled:cursor-not-allowed text-white text-xs font-black shadow-sm transition-all cursor-pointer"
              >
                {isLunchBreakConflict
                  ? 'Blocked (Lunch Break)'
                  : isOutsideClassHours
                  ? 'Outside Class Hours'
                  : isInvalidDuration
                  ? 'Only 1 Hr or 2 Hrs Allowed'
                  : isEditing
                  ? 'Save Changes'
                  : 'Assign to Schedule'}
              </button>
            </div>
          </div>
        </form>
    </RightSideModal>
  );
};
