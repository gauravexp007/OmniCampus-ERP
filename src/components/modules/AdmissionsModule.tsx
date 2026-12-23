import React, { useState } from 'react';
import { createPortal } from 'react-dom';
import {
  UserCheck,
  Search,
  Plus,
  Trash2,
  X,
  Eye,
  QrCode,
  MapPin,
  Phone,
  Mail,
  Send,
  CheckCircle2,
  Clock,
  AlertCircle,
  Loader2,
  KeyRound,
} from 'lucide-react';
import { useERP } from '../../context/ERPContext';
import { AdmissionCandidate } from '../../types';
import { RightSideModal } from '../common/RightSideModal';
import { AdmissionQRFormPanel } from './AdmissionQRFormPanel';
import { getGoogleFormsAccessToken, signInGoogleForms } from '../../services/googleFormsService';
import { isApprovingCandidateEmailValid } from '../../utils/admissionHelpers';

export const AdmissionsModule: React.FC = () => {
  const {
    admissions,
    addAdmission,
    updateAdmissionStage,
    deleteAdmission,
    onboardAndEmailRegisteredStudent,
    role,
    currentUser,
  } = useERP();
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedStage, setSelectedStage] = useState('All');
  const [selectedSource, setSelectedSource] = useState<'All' | 'Google Form' | 'Manual'>('All');
  const [selectedCandidateId, setSelectedCandidateId] = useState<string | null>(null);
  const [isAddModalOpen, setIsAddModalOpen] = useState(false);
  const [showQrPanel, setShowQrPanel] = useState(true);
  const [confirmEmailCandidate, setConfirmEmailCandidate] = useState<AdmissionCandidate | null>(null);
  const [confirmDeleteCandidate, setConfirmDeleteCandidate] = useState<AdmissionCandidate | null>(
    null
  );
  const [sendingEmailId, setSendingEmailId] = useState<string | null>(null);
  const [emailBanner, setEmailBanner] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const selectedCandidate =
    selectedCandidateId ? admissions.find((c) => c.id === selectedCandidateId) || null : null;

  // New applicant form state
  const [newApplicant, setNewApplicant] = useState({
    candidateName: '',
    email: '',
    phone: '',
    address: '',
    city: '',
    programApplied: 'B.Tech in Artificial Intelligence',
    stage: 'Applied' as AdmissionCandidate['stage'],
    entranceScore: 92,
  });

  const stages: AdmissionCandidate['stage'][] = [
    'Applied',
    'Reviewing',
    'Interview Scheduled',
    'Offered',
    'Enrolled',
  ];

  const googleFormCount = admissions.filter((c) => c.source === 'Google Form').length;

  const filteredCandidates = admissions.filter((c) => {
    const q = (searchQuery || '').toLowerCase();
    const matchesQuery =
      String(c.candidateName || '').toLowerCase().includes(q) ||
      String(c.applicationNo || '').toLowerCase().includes(q) ||
      String(c.programApplied || '').toLowerCase().includes(q) ||
      String(c.email || '').toLowerCase().includes(q) ||
      String(c.city || '').toLowerCase().includes(q) ||
      String(c.phone || '').toLowerCase().includes(q);
    const matchesStage = selectedStage === 'All' || c.stage === selectedStage;
    const candidateSource = c.source === 'Google Form' ? 'Google Form' : 'Manual';
    const matchesSource = selectedSource === 'All' || candidateSource === selectedSource;
    return matchesQuery && matchesStage && matchesSource;
  });

  const handleAddApplicant = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newApplicant.candidateName.trim()) return;

    addAdmission({
      applicationNo: `ADM-2026-${Math.floor(1000 + Math.random() * 9000)}`,
      candidateName: newApplicant.candidateName.trim(),
      email:
        newApplicant.email.trim() ||
        `${newApplicant.candidateName.toLowerCase().replace(/\s+/g, '.')}@email.com`,
      phone: newApplicant.phone.trim() || '+1 (555) 234-5678',
      address: newApplicant.address.trim() || undefined,
      city: newApplicant.city.trim() || undefined,
      programApplied: newApplicant.programApplied,
      appliedDate: new Date().toISOString().split('T')[0],
      stage: newApplicant.stage,
      entranceScore: Number(newApplicant.entranceScore) || 90,
      documentsVerified: false,
      assignedCounselor: 'Admissions Office',
      source: 'Manual',
    });

    setIsAddModalOpen(false);
    setNewApplicant({
      candidateName: '',
      email: '',
      phone: '',
      address: '',
      city: '',
      programApplied: 'B.Tech in Artificial Intelligence',
      stage: 'Applied',
      entranceScore: 92,
    });
  };

  const executeSendSingleLoginMail = async (candidate: AdmissionCandidate) => {
    setConfirmEmailCandidate(null);
    setEmailBanner(null);
    setSendingEmailId(candidate.id);
    try {
      let token = getGoogleFormsAccessToken() || undefined;
      if (!token) {
        const authRes = await signInGoogleForms(currentUser?.email || undefined);
        token = authRes.accessToken;
      }
      const result = await onboardAndEmailRegisteredStudent(candidate, token);
      if (result.ok && result.emailSent) {
        setEmailBanner({
          type: 'success',
          text: result.alreadyExisted
            ? `Approved and sent login portal confirmation email to ${candidate.email} (existing student account linked).`
            : `Approved ${candidate.candidateName}, created student account, and emailed login password & ERP portal URL to ${candidate.email}.`,
        });
      } else {
        setEmailBanner({
          type: 'error',
          text: result.error || `Could not send registration email to ${candidate.email}.`,
        });
      }
    } catch (err) {
      let errText = 'Student onboarding or email delivery failed.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message);
          errText = parsed?.error || err.message;
        } catch {
          errText = err.message;
        }
      }
      setEmailBanner({
        type: 'error',
        text: errText,
      });
    } finally {
      setSendingEmailId(null);
    }
  };

  return (
    <div className="space-y-4 animate-in fade-in duration-150">
      {/* Header */}
      <div className="bg-white rounded-xl p-4 md:p-5 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-lg font-bold text-slate-900">Admissions Pipeline</h2>
            <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-700">
              {admissions.length} {admissions.length === 1 ? 'Applicant' : 'Applicants'}
            </span>
            {googleFormCount > 0 && (
              <span className="px-2 py-0.5 rounded-md text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                {googleFormCount} via Google Form
              </span>
            )}
          </div>
        </div>

        {role === 'Admin' && (
          <div className="flex flex-wrap items-center gap-2 self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setShowQrPanel((prev) => !prev)}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer border ${
                showQrPanel
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200'
                  : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
              }`}
            >
              <QrCode className="w-4 h-4" />
              <span>{showQrPanel ? 'Hide QR Form' : 'Registration QR'}</span>
            </button>

            <button
              type="button"
              onClick={() => setIsAddModalOpen(true)}
              className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>New Application</span>
            </button>
          </div>
        )}
      </div>

      {/* Admin-only Google Registration Form & Scannable QR Code Panel */}
      {role === 'Admin' && showQrPanel && (
        <AdmissionQRFormPanel
          onFetchedStudents={(fetched) => {
            if (fetched.length > 0) {
              setSelectedSource('Google Form');
              setSelectedStage('All');
            }
          }}
        />
      )}

      {emailBanner && (
        <div
          className={`flex items-start gap-2 p-3 rounded-xl border text-xs ${
            emailBanner.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-700'
          }`}
        >
          {emailBanner.type === 'success' ? (
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-emerald-600" />
          ) : (
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
          )}
          <span className="flex-1">{emailBanner.text}</span>
          <button
            type="button"
            onClick={() => setEmailBanner(null)}
            className="opacity-70 hover:opacity-100"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Filter / Search Bar */}
      <div className="bg-white rounded-xl p-3 border border-slate-200 shadow-xs flex flex-col lg:flex-row lg:flex-wrap items-stretch lg:items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            placeholder="Search by candidate name, email, city, phone, ID, or course..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
          <select
            value={selectedSource}
            onChange={(e) =>
              setSelectedSource(e.target.value as 'All' | 'Google Form' | 'Manual')
            }
            aria-label="Filter by source"
            className="w-full sm:w-40 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-700"
          >
            <option value="All">All Sources</option>
            <option value="Google Form">Google Form</option>
            <option value="Manual">Manual Entry</option>
          </select>

          <select
            value={selectedStage}
            onChange={(e) => setSelectedStage(e.target.value)}
            aria-label="Filter by stage"
            className="w-full sm:w-44 px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-700"
          >
            <option value="All">All Stages</option>
            {stages.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Applicants List / Table */}
      {filteredCandidates.length > 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                <tr>
                  <th className="px-4 py-3">App ID</th>
                  <th className="px-4 py-3">Applicant</th>
                  <th className="px-4 py-3">Contact & City</th>
                  <th className="px-4 py-3">Course Preferred</th>
                  <th className="px-4 py-3">Profile & Login Mail</th>
                  <th className="px-4 py-3">Stage</th>
                  <th className="px-4 py-3">Applied Date</th>
                  {role === 'Admin' && <th className="px-4 py-3 text-right">Actions</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-slate-700">
                {filteredCandidates.map((cand) => (
                  <tr key={cand.id} className="hover:bg-slate-50/70 transition-colors">
                    <td className="px-4 py-3">
                      <span className="font-mono text-[11px] font-semibold text-indigo-600 block">
                        {cand.applicationNo}
                      </span>
                      {cand.enrollmentNo && (
                        <span className="font-mono text-[10px] text-slate-500 block mt-0.5">
                          {cand.enrollmentNo}
                        </span>
                      )}
                      {cand.source === 'Google Form' && (
                        <span className="inline-block mt-1 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          Google Form
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-900">{cand.candidateName}</p>
                      <p className="text-[10px] text-slate-400">{cand.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-[11px] font-medium text-slate-700">
                        {cand.phone || '—'}
                      </p>
                      <p className="text-[10px] text-slate-400">
                        {cand.city || '—'}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-slate-700 font-medium">
                      {cand.programApplied}
                    </td>
                    <td className="px-4 py-3">
                      {cand.registrationEmailStatus === 'Sent' ||
                      (cand.stage === 'Enrolled' && cand.studentAccountProvisioned) ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>Approved &amp; Mail Sent</span>
                        </span>
                      ) : cand.registrationEmailStatus === 'Failed' ? (
                        <span
                          title={cand.registrationEmailError || 'Email delivery failed'}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-rose-50 text-rose-700 border border-rose-200"
                        >
                          <AlertCircle className="w-3 h-3" />
                          <span>Mail Failed</span>
                        </span>
                      ) : cand.source === 'Google Form' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-50 text-amber-700 border border-amber-200">
                          <Clock className="w-3 h-3" />
                          <span>Pending Mail</span>
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400">Manual Entry</span>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      {role === 'Admin' ? (
                        <select
                          value={cand.stage}
                          onChange={(e) =>
                            updateAdmissionStage(
                              cand.id,
                              e.target.value as AdmissionCandidate['stage']
                            )
                          }
                          className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 border border-slate-200 text-slate-800"
                        >
                          {stages.map((s) => (
                            <option key={s} value={s}>
                              {s}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                          {cand.stage}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-slate-500 text-[11px]">{cand.appliedDate}</td>
                    {role === 'Admin' && (
                      <td className="px-4 py-3 text-right">
                        <div className="flex items-center justify-end gap-1">
                          {isApprovingCandidateEmailValid(cand.email) &&
                            cand.registrationEmailStatus !== 'Sent' && (
                              <button
                                type="button"
                                disabled={sendingEmailId === cand.id}
                                onClick={() => setConfirmEmailCandidate(cand)}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-semibold disabled:opacity-50 cursor-pointer transition-colors"
                                title={
                                  cand.registrationEmailStatus === 'Failed'
                                    ? 'Retry Approving & Sending Student Login Email'
                                    : 'Approve Student & Send Login Email'
                                }
                              >
                                {sendingEmailId === cand.id ? (
                                  <Loader2 className="w-3 h-3 animate-spin" />
                                ) : (
                                  <Send className="w-3 h-3" />
                                )}
                                <span>
                                  {cand.registrationEmailStatus === 'Failed'
                                    ? 'Retry Mail'
                                    : 'Approve & Mail'}
                                </span>
                              </button>
                            )}
                          <button
                            onClick={() => setSelectedCandidateId(cand.id)}
                            className="p-1 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                            title="View Details"
                          >
                            <Eye className="w-3.5 h-3.5" />
                          </button>
                          <button
                            onClick={() => setConfirmDeleteCandidate(cand)}
                            className="p-1 rounded text-slate-400 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                            title="Delete Applicant"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        /* Clean Minimalist Empty State */
        <div className="bg-white rounded-xl border border-slate-200 p-12 text-center shadow-xs">
          <div className="w-12 h-12 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center mx-auto mb-3">
            <UserCheck className="w-6 h-6" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">No Admission Records Found</h3>
          <p className="text-xs text-slate-400 max-w-sm mx-auto mt-1 mb-4">
            {searchQuery || selectedStage !== 'All' || selectedSource !== 'All'
              ? 'No applicants match your active search criteria.'
              : 'No admission applications yet. Students who submit the QR Google Form will appear here.'}
          </p>
          {role === 'Admin' && (
            <button
              onClick={() => setIsAddModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Application</span>
            </button>
          )}
        </div>
      )}

      {/* Add Applicant Modal */}
      <RightSideModal
        isOpen={isAddModalOpen}
        onClose={() => setIsAddModalOpen(false)}
        maxWidthClass="max-w-lg"
      >
        <div className="flex items-center justify-between pb-3 border-b border-slate-100">
          <h3 className="text-sm font-bold text-slate-900">New Admission Application</h3>
          <button
            onClick={() => setIsAddModalOpen(false)}
            className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleAddApplicant} className="space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Applicant Full Name *
              </label>
              <input
                type="text"
                required
                placeholder="e.g. David Miller"
                value={newApplicant.candidateName}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, candidateName: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Email Address
              </label>
              <input
                type="email"
                placeholder="applicant@email.com"
                value={newApplicant.email}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, email: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 43210"
                value={newApplicant.phone}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, phone: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                City
              </label>
              <input
                type="text"
                placeholder="e.g. Bengaluru"
                value={newApplicant.city}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, city: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Address
              </label>
              <input
                type="text"
                placeholder="Full residential address"
                value={newApplicant.address}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, address: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div className="sm:col-span-2">
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Course Preferred
              </label>
              <input
                type="text"
                placeholder="e.g. B.Tech in Artificial Intelligence"
                value={newApplicant.programApplied}
                onChange={(e) =>
                  setNewApplicant({ ...newApplicant, programApplied: e.target.value })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Entrance / Test Score (%)
              </label>
              <input
                type="number"
                min="0"
                max="100"
                value={newApplicant.entranceScore}
                onChange={(e) =>
                  setNewApplicant({
                    ...newApplicant,
                    entranceScore: Number(e.target.value),
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              />
            </div>

            <div>
              <label className="block text-[11px] font-semibold text-slate-700 mb-1">
                Pipeline Stage
              </label>
              <select
                value={newApplicant.stage}
                onChange={(e) =>
                  setNewApplicant({
                    ...newApplicant,
                    stage: e.target.value as AdmissionCandidate['stage'],
                  })
                }
                className="w-full px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-lg focus:outline-hidden focus:ring-1 focus:ring-indigo-500 text-slate-800"
              >
                {stages.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setIsAddModalOpen(false)}
              className="px-3 py-1.5 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-3.5 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold"
            >
              Save Application
            </button>
          </div>
        </form>
      </RightSideModal>

      {/* Candidate Details Modal */}
      <RightSideModal
        isOpen={Boolean(selectedCandidate)}
        onClose={() => setSelectedCandidateId(null)}
        maxWidthClass="max-w-md"
      >
        {selectedCandidate && (
          <>
            <div className="flex items-center justify-between pb-3 border-b border-slate-100">
              <h3 className="text-sm font-bold text-slate-900">Application File</h3>
              <button
                onClick={() => setSelectedCandidateId(null)}
                className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-indigo-600 font-bold text-xs">
                    {selectedCandidate.applicationNo}
                  </span>
                  {selectedCandidate.enrollmentNo && (
                    <span className="font-mono px-2 py-0.5 rounded text-[10px] font-semibold bg-slate-100 text-slate-700">
                      {selectedCandidate.enrollmentNo}
                    </span>
                  )}
                  {selectedCandidate.source === 'Google Form' && (
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                      Google Form Submission
                    </span>
                  )}
                </div>
                <h4 className="font-bold text-slate-900 text-sm mt-1">
                  {selectedCandidate.candidateName}
                </h4>
                <p className="text-slate-500">{selectedCandidate.programApplied}</p>
              </div>

              <div className="bg-slate-50 rounded-lg p-3 space-y-2 border border-slate-100">
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 inline-flex items-center gap-1 shrink-0">
                    <Mail className="w-3 h-3" /> Email:
                  </span>
                  <span className="font-semibold text-slate-800 text-right break-all">
                    {selectedCandidate.email}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 inline-flex items-center gap-1 shrink-0">
                    <Phone className="w-3 h-3" /> Phone:
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedCandidate.phone || 'Not provided'}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500 inline-flex items-center gap-1 shrink-0">
                    <MapPin className="w-3 h-3" /> City:
                  </span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedCandidate.city || 'Not provided'}
                  </span>
                </div>
                <div className="flex flex-col gap-1 pt-1 border-t border-slate-200/70">
                  <span className="text-slate-500">Address:</span>
                  <span className="font-semibold text-slate-800 whitespace-pre-wrap">
                    {selectedCandidate.address || 'Not provided'}
                  </span>
                </div>
                <div className="flex justify-between gap-3 pt-1 border-t border-slate-200/70">
                  <span className="text-slate-500">Course Preferred:</span>
                  <span className="font-semibold text-slate-800 text-right">
                    {selectedCandidate.programApplied}
                  </span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Current Stage:</span>
                  <span className="font-semibold text-indigo-600">{selectedCandidate.stage}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-slate-500">Submission Date:</span>
                  <span className="font-semibold text-slate-800">
                    {selectedCandidate.appliedDate}
                  </span>
                </div>
                <div className="flex justify-between gap-3 pt-1 border-t border-slate-200/70">
                  <span className="text-slate-500 inline-flex items-center gap-1 shrink-0">
                    <KeyRound className="w-3 h-3" /> Student Login Mail:
                  </span>
                  <span
                    className={`font-semibold text-right ${
                      selectedCandidate.registrationEmailStatus === 'Sent'
                        ? 'text-emerald-600'
                        : selectedCandidate.registrationEmailStatus === 'Failed'
                        ? 'text-rose-600'
                        : 'text-amber-600'
                    }`}
                  >
                    {selectedCandidate.registrationEmailStatus === 'Sent'
                      ? 'Sent (Profile Created)'
                      : selectedCandidate.registrationEmailStatus === 'Failed'
                      ? 'Failed'
                      : 'Pending'}
                  </span>
                </div>
                {selectedCandidate.registrationEmailSentAt && (
                  <div className="flex justify-between gap-3">
                    <span className="text-slate-500">Email Sent At:</span>
                    <span className="font-medium text-slate-700 text-right">
                      {new Date(selectedCandidate.registrationEmailSentAt).toLocaleString()}
                    </span>
                  </div>
                )}
                {selectedCandidate.registrationEmailStatus === 'Failed' &&
                  selectedCandidate.registrationEmailError && (
                    <p className="text-[11px] text-rose-600 bg-rose-50 p-2 rounded border border-rose-200">
                      {selectedCandidate.registrationEmailError}
                    </p>
                  )}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
              {role === 'Admin' &&
              isApprovingCandidateEmailValid(selectedCandidate.email) &&
              selectedCandidate.registrationEmailStatus !== 'Sent' ? (
                <button
                  type="button"
                  disabled={sendingEmailId === selectedCandidate.id}
                  onClick={() => setConfirmEmailCandidate(selectedCandidate)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-60 text-white text-xs font-semibold cursor-pointer"
                >
                  {sendingEmailId === selectedCandidate.id ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Send className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {selectedCandidate.registrationEmailStatus === 'Failed'
                      ? 'Retry Login Mail'
                      : 'Create Profile & Send Mail'}
                  </span>
                </button>
              ) : (
                <div />
              )}

              <button
                onClick={() => setSelectedCandidateId(null)}
                className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Close
              </button>
            </div>
          </>
        )}
      </RightSideModal>

      {/* Explicit Confirmation Modal before sending Gmail Registration Successful Mail */}
      {confirmEmailCandidate &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-start gap-2.5">
                  <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 border border-emerald-200 flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </div>
                  <div>
                    <h4 className="text-sm font-bold text-slate-900">
                      Create Student Profile & Send Login Mail?
                    </h4>
                    <p className="text-xs text-slate-500 mt-1">
                      This will create the Student Profile in the database and send portal login setup
                      instructions to this student&apos;s registered email address.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmEmailCandidate(null)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="bg-slate-50 rounded-lg p-3 border border-slate-200 text-xs space-y-1.5">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Student Name:</span>
                  <span className="font-semibold text-slate-900 text-right">
                    {confirmEmailCandidate.candidateName}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Registered Email:</span>
                  <span className="font-semibold text-indigo-700 text-right break-all">
                    {confirmEmailCandidate.email}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500">Course Preferred:</span>
                  <span className="font-medium text-slate-800 text-right">
                    {confirmEmailCandidate.programApplied}
                  </span>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmEmailCandidate(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => executeSendSingleLoginMail(confirmEmailCandidate)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Confirm & Send Mail</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Explicit Confirmation Modal before deleting an Admission Approval record */}
      {confirmDeleteCandidate &&
        typeof document !== 'undefined' &&
        createPortal(
          <div className="fixed inset-0 z-[140] bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-5 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-900">Delete Admission Approval?</h4>
                  <p className="text-xs text-slate-500 mt-1">
                    This permanently deletes <strong>{confirmDeleteCandidate.candidateName}</strong> (
                    {confirmDeleteCandidate.email || 'No email'}) and any linked student records from
                    the database. If they submit the registration form again later, their new entry
                    will appear when fetching admissions.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCandidate(null)}
                  className="p-1 rounded-md text-slate-400 hover:text-slate-700 hover:bg-slate-100"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCandidate(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 text-xs font-semibold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    const target = confirmDeleteCandidate;
                    setConfirmDeleteCandidate(null);
                    if (selectedCandidateId === target.id) {
                      setSelectedCandidateId(null);
                    }
                    await deleteAdmission(target.id);
                    setEmailBanner({
                      type: 'success',
                      text: `Permanently deleted ${target.candidateName} from the database. This entry will not appear again on fetch.`,
                    });
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Confirm Delete</span>
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </div>
  );
};
