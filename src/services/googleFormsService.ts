import {
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import {
  workspaceAuth,
  workspaceErpAuth,
  browserPopupRedirectResolver,
  getOrderedWorkspaceAuthCandidates,
  pinWorkspaceAuthKind,
} from '../lib/firebase';
import {
  formatCrossBrowserAuthError,
  getFirebaseAuthErrorCode,
} from '../utils/authHelpers';
import {
  AdmissionFormConfig,
  AdmissionFormFieldQuestionIds,
} from '../types';

export const GOOGLE_FORMS_SCOPES = [
  'https://www.googleapis.com/auth/drive',
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/drive.readonly',
  'https://www.googleapis.com/auth/forms.body',
  'https://www.googleapis.com/auth/forms.body.readonly',
  'https://www.googleapis.com/auth/forms.responses.readonly',
  'https://www.googleapis.com/auth/gmail.send',
];

function buildWorkspaceAuthProvider(loginHintEmail?: string): GoogleAuthProvider {
  const provider = new GoogleAuthProvider();
  GOOGLE_FORMS_SCOPES.forEach((scope) => {
    provider.addScope(scope);
  });
  const cleanHint = (loginHintEmail || '').trim().toLowerCase();
  if (cleanHint) {
    provider.setCustomParameters({
      login_hint: cleanHint,
      include_granted_scopes: 'true',
    });
  } else {
    provider.setCustomParameters({
      prompt: 'select_account',
      include_granted_scopes: 'true',
    });
  }
  return provider;
}

// In-memory only OAuth access token cache with expiry tracking (never stored in localStorage/sessionStorage)
const ACCESS_TOKEN_TTL_MS = 50 * 60 * 1000; // Refresh proactively before Google's 60-min OAuth token expiry
let cachedAccessToken: string | null = null;
let cachedAccessTokenExpiresAt = 0;
let inFlightSignInPromise: Promise<{ user: User; accessToken: string }> | null = null;

function mapWorkspaceAuthError(err: unknown): Error {
  return new Error(formatCrossBrowserAuthError(err, 'workspace'));
}

export const initGoogleFormsAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  const uniqueAuths =
    workspaceAuth === workspaceErpAuth ? [workspaceAuth] : [workspaceAuth, workspaceErpAuth];

  const handleState = () => {
    const validToken = getGoogleFormsAccessToken();
    const activeUser = uniqueAuths.map((a) => a.currentUser).find(Boolean) || null;
    if (activeUser && validToken) {
      onAuthSuccess?.(activeUser, validToken);
    } else if (!inFlightSignInPromise) {
      if (!validToken) {
        cachedAccessToken = null;
        cachedAccessTokenExpiresAt = 0;
      }
      onAuthFailure?.();
    }
  };

  const unsubscribers = uniqueAuths.map((authInstance) =>
    onAuthStateChanged(authInstance, () => handleState())
  );

  return () => {
    unsubscribers.forEach((unsub) => unsub());
  };
};

export const signInGoogleForms = async (loginHintEmail?: string): Promise<{
  user: User;
  accessToken: string;
}> => {
  if (inFlightSignInPromise) {
    return inFlightSignInPromise;
  }

  // Pick candidates synchronously inside the click handler so the first popup preserves user gesture
  const candidates = getOrderedWorkspaceAuthCandidates();
  const provider = buildWorkspaceAuthProvider(loginHintEmail);

  inFlightSignInPromise = (async () => {
    try {
      let lastError: unknown = null;

      for (let i = 0; i < candidates.length; i++) {
        const candidate = candidates[i];
        try {
          const result = await signInWithPopup(
            candidate.authInstance,
            provider,
            browserPopupRedirectResolver
          );
          const credential = GoogleAuthProvider.credentialFromResult(result);
          if (!credential?.accessToken) {
            throw new Error('Unable to obtain Google access token. Please try signing in again.');
          }
          pinWorkspaceAuthKind(candidate.kind);
          cachedAccessToken = credential.accessToken;
          cachedAccessTokenExpiresAt = Date.now() + ACCESS_TOKEN_TTL_MS;
          return {
            user: result.user,
            accessToken: cachedAccessToken,
          };
        } catch (err) {
          lastError = err;
          const code = getFirebaseAuthErrorCode(err);
          const canFallback =
            i < candidates.length - 1 &&
            (code === 'auth/unauthorized-domain' ||
              code === 'auth/operation-not-allowed' ||
              code === 'auth/invalid-api-key');

          if (canFallback) {
            // Switch immediately to the alternate Firebase project where this host is authorized
            pinWorkspaceAuthKind(candidates[i + 1].kind);
            continue;
          }
          throw err;
        }
      }

      throw lastError || new Error('Unable to authenticate with Google.');
    } catch (err) {
      throw mapWorkspaceAuthError(err);
    } finally {
      inFlightSignInPromise = null;
    }
  })();

  return inFlightSignInPromise;
};

export const setGoogleFormsAccessToken = (token: string | null) => {
  if (!token) {
    cachedAccessToken = null;
    cachedAccessTokenExpiresAt = 0;
    return;
  }
  cachedAccessToken = token;
  cachedAccessTokenExpiresAt = Date.now() + ACCESS_TOKEN_TTL_MS;
};

export const getGoogleFormsAccessToken = (): string | null => {
  if (!cachedAccessToken) return null;
  if (Date.now() >= cachedAccessTokenExpiresAt) {
    cachedAccessToken = null;
    cachedAccessTokenExpiresAt = 0;
    return null;
  }
  return cachedAccessToken;
};

export const clearGoogleFormsAccessToken = () => {
  cachedAccessToken = null;
  cachedAccessTokenExpiresAt = 0;
};

export interface ParsedFormSubmission {
  responseId: string;
  candidateName: string;
  email: string;
  phone: string;
  address: string;
  city: string;
  coursePreferred: string;
  submittedAt: string;
}

const DEFAULT_COURSE_OPTIONS = [
  'B.Tech in Computer Science & AI',
  'B.Tech in Electronics & Robotics',
  'B.Tech in Mechanical & Aerospace',
  'B.Tech in Biomedical Engineering',
  'B.Sc in Data Science & Analytics',
  'MBA in Technology Management',
  'M.Tech in Artificial Intelligence',
];

const FORMS_API_BASE = 'https://forms.googleapis.com/v1/forms';

async function parseGoogleApiError(res: Response, fallback: string): Promise<string> {
  try {
    const json = await res.json();
    const message = json?.error?.message;
    if (res.status === 401 || res.status === 403) {
      const lowerMsg = String(message || '').toLowerCase();
      if (
        res.status === 401 ||
        lowerMsg.includes('credential') ||
        lowerMsg.includes('token') ||
        lowerMsg.includes('unauthenticated') ||
        lowerMsg.includes('insufficient') ||
        lowerMsg.includes('scope')
      ) {
        clearGoogleFormsAccessToken();
      }
      return message || 'Google session expired or permission was denied. Please sign in with Google again.';
    }
    return message || fallback;
  } catch {
    if (res.status === 401) {
      clearGoogleFormsAccessToken();
    }
    return fallback;
  }
}

export function extractFormIdFromInput(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  // Match /forms/d/<ID>/edit or /forms/d/<ID>
  const directMatch = trimmed.match(/\/forms\/d\/([a-zA-Z0-9_-]{10,})/);
  if (directMatch && directMatch[1] !== 'e') {
    return directMatch[1];
  }

  // Raw Google Form ID (alphanumeric, dashes, underscores)
  if (/^[a-zA-Z0-9_-]{15,120}$/.test(trimmed)) {
    return trimmed;
  }

  return null;
}

function detectFieldQuestionIds(items: any[]): AdmissionFormFieldQuestionIds {
  const mapping: AdmissionFormFieldQuestionIds = {};
  if (!Array.isArray(items)) return mapping;

  const questionEntries: Array<{ questionId: string; title: string }> = [];

  for (const item of items) {
    const questionId: string | undefined = item?.questionItem?.question?.questionId;
    const title = String(item?.title || '').toLowerCase().trim();
    if (!questionId) continue;
    questionEntries.push({ questionId, title });

    if (
      !mapping.name &&
      (title === 'name' ||
        title.includes('full name') ||
        title.includes('student name') ||
        title.includes('applicant name') ||
        title.includes('candidate name') ||
        title.includes('your name'))
    ) {
      mapping.name = questionId;
    } else if (!mapping.email && (title.includes('email') || title.includes('e-mail'))) {
      mapping.email = questionId;
    } else if (
      !mapping.phone &&
      (title.includes('phone') ||
        title.includes('mobile') ||
        title.includes('contact') ||
        title.includes('whatsapp') ||
        title.includes('number'))
    ) {
      mapping.phone = questionId;
    } else if (!mapping.address && (title.includes('address') || title.includes('street'))) {
      mapping.address = questionId;
    } else if (!mapping.city && (title.includes('city') || title.includes('town') || title.includes('location'))) {
      mapping.city = questionId;
    } else if (
      !mapping.coursePreferred &&
      (title.includes('course') ||
        title.includes('program') ||
        title.includes('branch') ||
        title.includes('department') ||
        title.includes('stream') ||
        title.includes('degree'))
    ) {
      mapping.coursePreferred = questionId;
    }
  }

  // Positional fallback for standard 6-question registration forms if any header was renamed
  if (questionEntries.length >= 6) {
    if (!mapping.name) mapping.name = questionEntries[0].questionId;
    if (!mapping.email) mapping.email = questionEntries[1].questionId;
    if (!mapping.phone) mapping.phone = questionEntries[2].questionId;
    if (!mapping.address) mapping.address = questionEntries[3].questionId;
    if (!mapping.city) mapping.city = questionEntries[4].questionId;
    if (!mapping.coursePreferred) mapping.coursePreferred = questionEntries[5].questionId;
  }

  return mapping;
}

export async function createStudentRegistrationForm(
  accessToken: string,
  extraCourses: string[] = [],
  createdByEmail?: string
): Promise<AdmissionFormConfig> {
  const courseList = Array.from(
    new Set(
      [...DEFAULT_COURSE_OPTIONS, ...extraCourses.map((c) => c.trim()).filter(Boolean)]
    )
  ).slice(0, 20);

  // 1. Create empty Google Form
  const createRes = await fetch(FORMS_API_BASE, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      info: {
        title: 'Student Admission Registration Form',
        documentTitle: 'OmniCampus Student Admission Registration Form',
      },
    }),
  });

  if (!createRes.ok) {
    throw new Error(await parseGoogleApiError(createRes, 'Failed to create Google Form.'));
  }

  const createdForm = await createRes.json();
  const formId: string = createdForm.formId;
  if (!formId) {
    throw new Error('Google Forms API did not return a form ID.');
  }

  const safeFormId = encodeURIComponent(formId.trim());

  // 2. Add description and the 6 required registration fields
  const batchUpdateBody = {
    includeFormInResponse: true,
    requests: [
      {
        updateFormInfo: {
          info: {
            description:
              'Complete this registration form to apply for admission. Your application will be received directly by the Admissions Office.',
          },
          updateMask: 'description',
        },
      },
      {
        createItem: {
          item: {
            title: 'Name',
            description: 'Enter your full legal name',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 0 },
        },
      },
      {
        createItem: {
          item: {
            title: 'Email',
            description: 'Enter your active email address',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 1 },
        },
      },
      {
        createItem: {
          item: {
            title: 'Phone Number',
            description: 'Enter your mobile or contact phone number',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 2 },
        },
      },
      {
        createItem: {
          item: {
            title: 'Address',
            description: 'Enter your complete residential street address',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: true },
              },
            },
          },
          location: { index: 3 },
        },
      },
      {
        createItem: {
          item: {
            title: 'City',
            description: 'Enter your city of residence',
            questionItem: {
              question: {
                required: true,
                textQuestion: { paragraph: false },
              },
            },
          },
          location: { index: 4 },
        },
      },
      {
        createItem: {
          item: {
            title: 'Course Preferred',
            description: 'Select your preferred academic course / program',
            questionItem: {
              question: {
                required: true,
                choiceQuestion: {
                  type: 'DROP_DOWN',
                  options: courseList.map((value) => ({ value })),
                  shuffle: false,
                },
              },
            },
          },
          location: { index: 5 },
        },
      },
    ],
  };

  const updateRes = await fetch(`${FORMS_API_BASE}/${safeFormId}:batchUpdate`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(batchUpdateBody),
  });

  if (!updateRes.ok) {
    throw new Error(
      await parseGoogleApiError(updateRes, 'Google Form was created, but adding registration fields failed.')
    );
  }

  const updatedPayload = await updateRes.json();
  let formMeta = updatedPayload.form || createdForm;

  // 3. Publish the form so students scanning the QR code can submit responses immediately
  try {
    await fetch(`${FORMS_API_BASE}/${safeFormId}:setPublishSettings`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        publishSettings: {
          publishState: {
            isPublished: true,
            isAcceptingResponses: true,
          },
        },
      }),
    });

    // Re-fetch form to ensure responderUri reflects published state
    const refetchRes = await fetch(`${FORMS_API_BASE}/${safeFormId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (refetchRes.ok) {
      formMeta = await refetchRes.json();
    }
  } catch {
    // Some accounts publish forms automatically on creation; proceed with formMeta
  }

  const now = new Date().toISOString();
  const fieldQuestionIds = detectFieldQuestionIds(formMeta.items || []);
  const responderUri: string =
    formMeta.responderUri || `https://docs.google.com/forms/d/${formId}/viewform`;

  return {
    id: 'student_registration_form',
    formId,
    title: formMeta.info?.title || 'Student Admission Registration Form',
    responderUri,
    editUri: `https://docs.google.com/forms/d/${formId}/edit`,
    createdAt: now,
    updatedAt: now,
    createdByEmail,
    totalSyncedResponses: 0,
    fieldQuestionIds,
  };
}

export async function linkExistingGoogleForm(
  accessToken: string,
  formIdOrUrl: string,
  linkedByEmail?: string
): Promise<AdmissionFormConfig> {
  const formId = extractFormIdFromInput(formIdOrUrl);
  if (!formId) {
    throw new Error(
      'Please enter a valid Google Form edit URL (e.g., https://docs.google.com/forms/d/.../edit) or Form ID.'
    );
  }

  const safeFormId = encodeURIComponent(formId.trim());
  const res = await fetch(`${FORMS_API_BASE}/${safeFormId}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (!res.ok) {
    throw new Error(
      await parseGoogleApiError(res, 'Unable to read this Google Form. Make sure you have access to it.')
    );
  }

  const formMeta = await res.json();
  const now = new Date().toISOString();
  const fieldQuestionIds = detectFieldQuestionIds(formMeta.items || []);
  const responderUri: string =
    formMeta.responderUri || `https://docs.google.com/forms/d/${formId}/viewform`;

  return {
    id: 'student_registration_form',
    formId,
    title: formMeta.info?.title || 'Student Admission Registration Form',
    responderUri,
    editUri: `https://docs.google.com/forms/d/${formId}/edit`,
    createdAt: now,
    updatedAt: now,
    createdByEmail: linkedByEmail,
    totalSyncedResponses: 0,
    fieldQuestionIds,
  };
}

function getAnswerText(answers: Record<string, any> | undefined, questionId?: string): string {
  if (!answers || !questionId) return '';
  const entry = answers[questionId];
  const values: Array<{ value?: string }> | undefined = entry?.textAnswers?.answers;
  if (!Array.isArray(values) || values.length === 0) return '';
  return values
    .map((v) => String(v?.value || '').trim())
    .filter(Boolean)
    .join(', ');
}

function extractPublicResponderKey(uri?: string): string {
  const match = String(uri || '').match(/\/forms\/d\/e\/([a-zA-Z0-9_-]{10,})/);
  return match && match[1] ? match[1] : '';
}

function isLikelyPublicResponderId(formId: string): boolean {
  return /^1FAIpQL/i.test(formId.trim());
}

/**
 * Resolves a real Google Forms API edit ID when a config stores a public responder ID
 * (e.g. /forms/d/e/1FAIpQL...) or discovers the admin's latest registration Google Form from Drive.
 */
async function resolveEditFormFromDrive(
  accessToken: string,
  targetConfig?: AdmissionFormConfig | null
): Promise<{
  formId: string;
  title: string;
  responderUri: string;
  editUri: string;
  fieldQuestionIds: AdmissionFormFieldQuestionIds;
} | null> {
  const query = encodeURIComponent(
    "mimeType='application/vnd.google-apps.form' and trashed=false"
  );
  const driveRes = await fetch(
    `https://www.googleapis.com/drive/v3/files?q=${query}&orderBy=modifiedTime%20desc&pageSize=20&fields=files(id,name)`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );
  if (!driveRes.ok) return null;

  const driveData = await driveRes.json();
  const files: Array<{ id?: string; name?: string }> = Array.isArray(driveData?.files)
    ? driveData.files
    : [];
  if (files.length === 0) return null;

  const targetResponderKey =
    extractPublicResponderKey(targetConfig?.responderUri) ||
    (targetConfig?.formId && isLikelyPublicResponderId(targetConfig.formId)
      ? targetConfig.formId.trim()
      : '');
  const targetTitle = String(targetConfig?.title || '').toLowerCase().trim();

  let bestTitleFallback: {
    formId: string;
    title: string;
    responderUri: string;
    editUri: string;
    fieldQuestionIds: AdmissionFormFieldQuestionIds;
  } | null = null;

  for (const file of files.slice(0, 12)) {
    if (!file.id) continue;
    const metaRes = await fetch(`${FORMS_API_BASE}/${encodeURIComponent(file.id)}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!metaRes.ok) continue;
    const formMeta = await metaRes.json();
    const metaResponder = String(
      formMeta.responderUri || `https://docs.google.com/forms/d/${file.id}/viewform`
    );
    const metaTitle = String(
      formMeta?.info?.title || file.name || 'Student Admission Registration Form'
    );
    const candidate = {
      formId: file.id,
      title: metaTitle,
      responderUri: metaResponder,
      editUri: `https://docs.google.com/forms/d/${file.id}/edit`,
      fieldQuestionIds: detectFieldQuestionIds(formMeta.items || []),
    };

    if (targetResponderKey && extractPublicResponderKey(metaResponder) === targetResponderKey) {
      return candidate;
    }

    const lowerName = `${metaTitle} ${file.name || ''}`.toLowerCase();
    if (
      !bestTitleFallback &&
      ((targetTitle && lowerName.includes(targetTitle)) ||
        lowerName.includes('admission') ||
        lowerName.includes('registration'))
    ) {
      bestTitleFallback = candidate;
    }
  }

  return bestTitleFallback;
}

export async function findLatestRegistrationFormInDrive(
  accessToken: string,
  adminEmail?: string
): Promise<AdmissionFormConfig | null> {
  const resolved = await resolveEditFormFromDrive(accessToken, null);
  if (!resolved) return null;
  const now = new Date().toISOString();
  return {
    id: 'student_registration_form',
    formId: resolved.formId,
    title: resolved.title,
    responderUri: resolved.responderUri,
    editUri: resolved.editUri,
    createdAt: now,
    updatedAt: now,
    createdByEmail: adminEmail || undefined,
    totalSyncedResponses: 0,
    fieldQuestionIds: resolved.fieldQuestionIds,
  };
}

function extractFallbackFieldsFromAnswers(
  answers: Record<string, any> | undefined,
  mappedIds: Set<string>,
  current: {
    candidateName: string;
    email: string;
    phone: string;
    address: string;
    city: string;
    coursePreferred: string;
  }
) {
  if (!answers) return current;
  const result = { ...current };
  const unmappedValues: string[] = [];

  for (const [qId, entry] of Object.entries(answers)) {
    if (mappedIds.has(qId)) continue;
    const values: Array<{ value?: string }> | undefined = entry?.textAnswers?.answers;
    if (!Array.isArray(values) || values.length === 0) continue;
    const text = values
      .map((v) => String(v?.value || '').trim())
      .filter(Boolean)
      .join(', ');
    if (text) unmappedValues.push(text);
  }

  for (const val of unmappedValues) {
    if (!result.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val)) {
      result.email = val;
    } else if (!result.phone && /^[+]?[\d\s()-]{7,18}$/.test(val)) {
      result.phone = val;
    } else if (!result.candidateName && val.length <= 80 && !/\d{5,}/.test(val)) {
      result.candidateName = val;
    } else if (
      !result.coursePreferred &&
      /(b\.?tech|m\.?tech|b\.?sc|m\.?sc|mba|bca|mca|engineering|science|computer|ai|data|robotics|mechanical|biomedical|electronics)/i.test(
        val
      )
    ) {
      result.coursePreferred = val;
    } else if (!result.city && val.length <= 45) {
      result.city = val;
    } else if (!result.address) {
      result.address = val;
    }
  }

  return result;
}

export async function fetchGoogleFormResponses(
  accessToken: string,
  formConfig: AdmissionFormConfig
): Promise<{
  submissions: ParsedFormSubmission[];
  totalRawCount: number;
  updatedFieldQuestionIds: AdmissionFormFieldQuestionIds;
  resolvedFormId?: string;
  resolvedResponderUri?: string;
  resolvedEditUri?: string;
  serverNowMs?: number;
}> {
  let effectiveFormId = formConfig.formId.trim();
  let resolvedResponderUri: string | undefined;
  let resolvedEditUri: string | undefined;
  let fieldQuestionIds = { ...(formConfig.fieldQuestionIds || {}) };

  // If stored ID is a public responder link ID (/d/e/1FAIpQL...), resolve its real Forms API edit ID via Drive
  if (isLikelyPublicResponderId(effectiveFormId)) {
    const resolved = await resolveEditFormFromDrive(accessToken, formConfig);
    if (resolved) {
      effectiveFormId = resolved.formId;
      resolvedResponderUri = resolved.responderUri;
      resolvedEditUri = resolved.editUri;
      fieldQuestionIds = { ...fieldQuestionIds, ...resolved.fieldQuestionIds };
    }
  }

  let safeFormId = encodeURIComponent(effectiveFormId);

  // Always inspect form metadata if any question mapping is missing (or verify form ID validity)
  const needsMetaRefresh =
    !fieldQuestionIds.name ||
    !fieldQuestionIds.email ||
    !fieldQuestionIds.phone ||
    !fieldQuestionIds.address ||
    !fieldQuestionIds.city ||
    !fieldQuestionIds.coursePreferred;

  if (needsMetaRefresh) {
    const metaRes = await fetch(`${FORMS_API_BASE}/${safeFormId}`, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (metaRes.ok) {
      const formMeta = await metaRes.json();
      fieldQuestionIds = {
        ...fieldQuestionIds,
        ...detectFieldQuestionIds(formMeta.items || []),
      };
    } else if (metaRes.status === 404) {
      const resolved = await resolveEditFormFromDrive(accessToken, formConfig);
      if (resolved) {
        effectiveFormId = resolved.formId;
        resolvedResponderUri = resolved.responderUri;
        resolvedEditUri = resolved.editUri;
        fieldQuestionIds = { ...fieldQuestionIds, ...resolved.fieldQuestionIds };
        safeFormId = encodeURIComponent(effectiveFormId);
      }
    }
  }

  const sevenDaysMs = 7 * 24 * 60 * 60 * 1000;
  const initialCutoffMs = Date.now() - sevenDaysMs;
  const cutoffIso = new Date(initialCutoffMs).toISOString().replace(/\.\d{3}Z$/, 'Z');

  const buildResponsesUrl = (formIdEncoded: string, useFilter: boolean, pageToken?: string) => {
    const params = new URLSearchParams();
    params.set('pageSize', '5000');
    if (useFilter) {
      params.set('filter', `timestamp >= ${cutoffIso}`);
    }
    if (pageToken) {
      params.set('pageToken', pageToken);
    }
    return `${FORMS_API_BASE}/${formIdEncoded}/responses?${params.toString()}`;
  };

  let useServerFilter = true;
  let res = await fetch(buildResponsesUrl(safeFormId, useServerFilter), {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  // Fallback without server-side filter if Google rejects filter formatting
  if (res.status === 400) {
    useServerFilter = false;
    res = await fetch(buildResponsesUrl(safeFormId, false), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
  }

  // One automatic retry if stored formId returned 404 and Drive has the matching edit Form ID
  if (res.status === 404) {
    const resolved = await resolveEditFormFromDrive(accessToken, formConfig);
    if (resolved && resolved.formId !== effectiveFormId) {
      effectiveFormId = resolved.formId;
      resolvedResponderUri = resolved.responderUri;
      resolvedEditUri = resolved.editUri;
      fieldQuestionIds = { ...fieldQuestionIds, ...resolved.fieldQuestionIds };
      safeFormId = encodeURIComponent(effectiveFormId);
      res = await fetch(buildResponsesUrl(safeFormId, useServerFilter), {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      });
      if (res.status === 400) {
        useServerFilter = false;
        res = await fetch(buildResponsesUrl(safeFormId, false), {
          headers: {
            Authorization: `Bearer ${accessToken}`,
          },
        });
      }
    }
  }

  if (!res.ok) {
    throw new Error(
      await parseGoogleApiError(res, 'Failed to fetch responses from Google Forms.')
    );
  }

  const headerDateMs = Date.parse(res.headers.get('date') || '');
  const serverNowMs = Number.isFinite(headerDateMs) && headerDateMs > 0 ? headerDateMs : undefined;
  const effectiveNowMs = serverNowMs ?? Date.now();
  const cutoffMs = effectiveNowMs - sevenDaysMs;

  const responses: any[] = [];
  let pageData = await res.json();
  if (Array.isArray(pageData.responses)) {
    responses.push(...pageData.responses);
  }

  // If server-side timestamp filter returned empty (e.g. client clock skew or API filter quirk),
  // retry once without filter and apply the 7-day window against Google's server clock.
  if (useServerFilter && responses.length === 0) {
    const fallbackRes = await fetch(buildResponsesUrl(safeFormId, false), {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    });
    if (fallbackRes.ok) {
      useServerFilter = false;
      pageData = await fallbackRes.json();
      if (Array.isArray(pageData.responses)) {
        responses.push(...pageData.responses);
      }
    }
  }

  let pageCount = 1;
  while (pageData.nextPageToken && pageCount < 5) {
    const nextRes = await fetch(
      buildResponsesUrl(safeFormId, useServerFilter, String(pageData.nextPageToken)),
      {
        headers: {
          Authorization: `Bearer ${accessToken}`,
        },
      }
    );
    if (!nextRes.ok) break;
    pageData = await nextRes.json();
    if (Array.isArray(pageData.responses)) {
      responses.push(...pageData.responses);
    }
    pageCount += 1;
  }

  const mappedIds = new Set(
    Object.values(fieldQuestionIds).filter((v): v is string => Boolean(v))
  );

  const allParsed: ParsedFormSubmission[] = responses
    .map((resp) => {
      const answers = resp.answers || {};
      const responseId = String(resp.responseId || '').trim();
      const baseFields = {
        candidateName: getAnswerText(answers, fieldQuestionIds.name),
        email:
          getAnswerText(answers, fieldQuestionIds.email) ||
          String(resp.respondentEmail || '').trim(),
        phone: getAnswerText(answers, fieldQuestionIds.phone),
        address: getAnswerText(answers, fieldQuestionIds.address),
        city: getAnswerText(answers, fieldQuestionIds.city),
        coursePreferred: getAnswerText(answers, fieldQuestionIds.coursePreferred),
      };

      const filled = extractFallbackFieldsFromAnswers(answers, mappedIds, baseFields);
      const submittedAt = String(
        resp.lastSubmittedTime || resp.createTime || new Date(effectiveNowMs).toISOString()
      );

      return {
        responseId,
        candidateName: filled.candidateName || 'Unnamed Applicant',
        email: filled.email || '',
        phone: filled.phone || 'Not provided',
        address: filled.address || 'Not provided',
        city: filled.city || 'Not provided',
        coursePreferred: filled.coursePreferred || 'General Admission',
        submittedAt,
      };
    })
    .filter((s) => Boolean(s.responseId));

  const submissions = allParsed.filter((s) => {
    const submittedMs = Date.parse(s.submittedAt);
    if (Number.isFinite(submittedMs) && submittedMs > 0 && submittedMs < cutoffMs) {
      return false;
    }
    return true;
  });

  // Sort newest first
  submissions.sort(
    (a, b) => new Date(b.submittedAt).getTime() - new Date(a.submittedAt).getTime()
  );

  return {
    submissions,
    totalRawCount: allParsed.length,
    updatedFieldQuestionIds: fieldQuestionIds,
    resolvedFormId: effectiveFormId !== formConfig.formId ? effectiveFormId : undefined,
    resolvedResponderUri,
    resolvedEditUri,
    serverNowMs,
  };
}

function sanitizeHeaderValue(value: string): string {
  return String(value || '').replace(/[\r\n]+/g, ' ').trim();
}

function escapeHtml(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export interface StudentRegistrationEmailPayload {
  toEmail: string;
  studentName: string;
  enrollmentNo: string;
  coursePreferred: string;
  phone?: string;
  address?: string;
  city?: string;
  tempPassword?: string;
  accountAlreadyExisted?: boolean;
  resetEmailAlsoDispatched?: boolean;
  portalUrl: string;
  resetPasswordUrl?: string;
}

function encodeBase64StandardUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary);
}

async function sendGmailHtmlMessage(
  accessToken: string,
  cleanTo: string,
  subject: string,
  htmlBody: string,
  fallbackError: string
): Promise<{ messageId: string }> {
  const rawMime = [
    `To: ${cleanTo}`,
    `Subject: =?UTF-8?B?${encodeBase64StandardUtf8(subject)}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset="UTF-8"',
    '',
    htmlBody,
  ].join('\r\n');

  const res = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      raw: encodeBase64UrlUtf8(rawMime),
    }),
  });

  if (!res.ok) {
    throw new Error(await parseGoogleApiError(res, fallbackError));
  }

  const data = await res.json();
  return { messageId: String(data.id || '') };
}

/**
 * Sends a formal "Registration Approved" email with login credentials (or password
 * generation link for existing accounts) and a forced Login Page URL via the Gmail API.
 */
export async function sendStudentRegistrationEmail(
  accessToken: string,
  payload: StudentRegistrationEmailPayload
): Promise<{ messageId: string }> {
  const cleanTo = sanitizeHeaderValue(payload.toEmail).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error(`Invalid student email address: "${payload.toEmail}"`);
  }

  const subject = sanitizeHeaderValue(
    `Admission Approved — Your OmniCampus Login Credentials (${payload.enrollmentNo})`
  );

  const safeName = escapeHtml(payload.studentName);
  const safeEmail = escapeHtml(cleanTo);
  const safeEnrollment = escapeHtml(payload.enrollmentNo);
  const safeCourse = escapeHtml(payload.coursePreferred);
  const safePhone = escapeHtml(payload.phone || 'Not provided');
  const safeCity = escapeHtml(payload.city || 'Not provided');
  const safeAddress = escapeHtml(payload.address || 'Not provided');
  const safePortalUrl = escapeHtml(payload.portalUrl);
  const resetUrl =
    payload.resetPasswordUrl ||
    `${payload.portalUrl}${payload.portalUrl.includes('?') ? '&' : '?'}action=resetPassword`;
  const safeResetUrl = escapeHtml(resetUrl);

  const hasTempPassword = Boolean(payload.tempPassword && payload.tempPassword.trim());

  const credentialsBlock = hasTempPassword
    ? `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:8px;">
        <tr>
          <td style="padding:18px 20px;">
            <p style="margin:0 0 12px 0;font-size:13px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.4px;">Your Login Credentials</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="120" style="padding:5px 0;font-size:13px;color:#64748b;vertical-align:middle;">Email</td>
                <td style="padding:5px 0;font-size:13px;font-weight:600;color:#0f172a;vertical-align:middle;word-break:break-all;">${safeEmail}</td>
              </tr>
              <tr>
                <td width="120" style="padding:6px 0;font-size:13px;color:#64748b;vertical-align:middle;">Password</td>
                <td style="padding:6px 0;vertical-align:middle;">
                  <span style="display:inline-block;background-color:#eef2ff;color:#312e81;font-family:'Courier New',Courier,monospace;font-size:15px;font-weight:700;padding:5px 12px;border-radius:6px;letter-spacing:0.6px;border:1px solid #c7d2fe;">${escapeHtml(payload.tempPassword || '')}</span>
                </td>
              </tr>
            </table>
            <p style="margin:12px 0 0 0;font-size:12px;line-height:1.5;color:#475569;">
              Your student account has already been created and activated. Simply copy the password above and sign in on the Login Page. You can also change or reset your password anytime.
            </p>
          </td>
        </tr>
      </table>
    `
    : `
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;background-color:#f8fafc;border:1px solid #cbd5e1;border-left:4px solid #4f46e5;border-radius:8px;">
        <tr>
          <td style="padding:18px 20px;">
            <p style="margin:0 0 10px 0;font-size:13px;font-weight:700;color:#0f172a;text-transform:uppercase;letter-spacing:0.4px;">Portal Access Activated</p>
            <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td width="120" style="padding:4px 0;font-size:13px;color:#64748b;">Email</td>
                <td style="padding:4px 0;font-size:13px;font-weight:600;color:#0f172a;word-break:break-all;">${safeEmail}</td>
              </tr>
            </table>
            <p style="margin:10px 0 0 0;font-size:12px;line-height:1.5;color:#475569;">
              Your account is active and approved. Sign in with your existing password, or use the password reset link${
                payload.resetEmailAlsoDispatched ? ' sent separately to your inbox' : ''
              } to set a new password.
            </p>
          </td>
        </tr>
      </table>
    `;

  const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#132c4e;padding:26px 30px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#93c5fd;">OmniCampus University ERP</p>
              <h1 style="margin:6px 0 0 0;font-size:21px;font-weight:700;color:#ffffff;line-height:1.3;">Admission Approved</h1>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px 30px;font-size:14px;line-height:1.6;color:#334155;">
              <p style="margin:0 0 12px 0;color:#0f172a;">Dear <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 18px 0;">
                Your student registration has been approved and your OmniCampus ERP account is ready to use.
              </p>

              ${credentialsBlock}

              <!-- Student Profile Summary Table -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 24px 0;border:1px solid #e2e8f0;border-radius:8px;overflow:hidden;">
                <tr>
                  <td colspan="2" style="background-color:#f8fafc;padding:10px 16px;font-size:12px;font-weight:700;color:#0f172a;border-bottom:1px solid #e2e8f0;">
                    Student Profile Details
                  </td>
                </tr>
                <tr>
                  <td width="145" style="padding:9px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Enrollment No</td>
                  <td style="padding:9px 16px;font-size:12.5px;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;">${safeEnrollment}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:9px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Program</td>
                  <td style="padding:9px 16px;font-size:12.5px;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;">${safeCourse}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:9px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Phone</td>
                  <td style="padding:9px 16px;font-size:12.5px;color:#334155;border-bottom:1px solid #f1f5f9;">${safePhone}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:9px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">City</td>
                  <td style="padding:9px 16px;font-size:12.5px;color:#334155;border-bottom:1px solid #f1f5f9;">${safeCity}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:9px 16px;font-size:12.5px;color:#64748b;">Address</td>
                  <td style="padding:9px 16px;font-size:12.5px;color:#334155;">${safeAddress}</td>
                </tr>
              </table>

              <!-- Action Buttons -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:24px 0 20px 0;">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:4px 6px;">
                          <a href="${safePortalUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:8px;">
                            Sign In to Portal
                          </a>
                        </td>
                        <td style="padding:4px 6px;">
                          <a href="${safeResetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#ffffff;color:#1e293b;text-decoration:none;font-weight:600;font-size:13px;padding:11px 20px;border-radius:8px;border:1px solid #cbd5e1;">
                            Reset Password
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;word-break:break-all;">
                Login URL: <a href="${safePortalUrl}" style="color:#4f46e5;text-decoration:underline;">${safePortalUrl}</a>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;padding:16px 30px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center;">
              OmniCampus University ERP • Admissions Office
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return sendGmailHtmlMessage(
    accessToken,
    cleanTo,
    subject,
    htmlBody,
    'Failed to send registration approval email via Gmail.'
  );
}

export interface RoleApprovalEmailPayload {
  toEmail: string;
  recipientName: string;
  approvedRole: 'Student' | 'Faculty' | 'Director';
  department?: string;
  idNumber?: string;
  portalUrl: string;
  resetPasswordUrl?: string;
  resetEmailAlsoDispatched?: boolean;
}

/**
 * Sends a formal "Account Approved" email via Gmail whenever the Administrator approves
 * a pending Student, Faculty, or Director sign-up request. Always routes the recipient
 * to the Login Page with options to sign in or reset their password.
 */
export async function sendRoleApprovalEmail(
  accessToken: string,
  payload: RoleApprovalEmailPayload
): Promise<{ messageId: string }> {
  const cleanTo = sanitizeHeaderValue(payload.toEmail).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanTo)) {
    throw new Error(`Invalid recipient email address: "${payload.toEmail}"`);
  }

  const subject = sanitizeHeaderValue(
    `${payload.approvedRole} Account Approved — Sign In to OmniCampus ERP`
  );

  const safeName = escapeHtml(payload.recipientName);
  const safeEmail = escapeHtml(cleanTo);
  const safeRole = escapeHtml(payload.approvedRole);
  const safeDept = escapeHtml(payload.department || 'Campus');
  const safeId = escapeHtml(payload.idNumber || 'Assigned upon sign-in');
  const safePortalUrl = escapeHtml(payload.portalUrl);
  const resetUrl =
    payload.resetPasswordUrl ||
    `${payload.portalUrl}${payload.portalUrl.includes('?') ? '&' : '?'}action=resetPassword`;
  const safeResetUrl = escapeHtml(resetUrl);

  const htmlBody = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1.0">
  <title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background-color:#f1f5f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#1e293b;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background-color:#f1f5f9;padding:28px 14px;">
    <tr>
      <td align="center">
        <table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background-color:#ffffff;border-radius:12px;border:1px solid #e2e8f0;overflow:hidden;">
          <!-- Header -->
          <tr>
            <td style="background-color:#132c4e;padding:26px 30px;">
              <p style="margin:0;font-size:11px;font-weight:700;letter-spacing:1px;text-transform:uppercase;color:#93c5fd;">OmniCampus University ERP</p>
              <h1 style="margin:6px 0 0 0;font-size:21px;font-weight:700;color:#ffffff;line-height:1.3;">${safeRole} Account Approved</h1>
            </td>
          </tr>

          <!-- Main Body -->
          <tr>
            <td style="padding:28px 30px;font-size:14px;line-height:1.6;color:#334155;">
              <p style="margin:0 0 12px 0;color:#0f172a;">Dear <strong>${safeName}</strong>,</p>
              <p style="margin:0 0 18px 0;">
                Your <strong>${safeRole}</strong> portal access request has been approved by the Administrator.
              </p>

              <!-- Account Details Table -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:18px 0 22px 0;border:1px solid #e2e8f0;border-left:4px solid #4f46e5;border-radius:8px;overflow:hidden;">
                <tr>
                  <td width="145" style="padding:10px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Email</td>
                  <td style="padding:10px 16px;font-size:12.5px;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;word-break:break-all;">${safeEmail}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:10px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Role</td>
                  <td style="padding:10px 16px;font-size:12.5px;font-weight:600;color:#0f172a;border-bottom:1px solid #f1f5f9;">${safeRole}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:10px 16px;font-size:12.5px;color:#64748b;border-bottom:1px solid #f1f5f9;">Department</td>
                  <td style="padding:10px 16px;font-size:12.5px;color:#334155;border-bottom:1px solid #f1f5f9;">${safeDept}</td>
                </tr>
                <tr>
                  <td width="145" style="padding:10px 16px;font-size:12.5px;color:#64748b;">ID Number</td>
                  <td style="padding:10px 16px;font-size:12.5px;font-weight:600;color:#0f172a;">${safeId}</td>
                </tr>
              </table>

              <p style="margin:0 0 20px 0;font-size:13px;color:#475569;">
                Sign in with the password you created during registration, or click <strong>Reset Password</strong> below to set a new password.${
                  payload.resetEmailAlsoDispatched
                    ? ' A password-reset link has also been sent to your email.'
                    : ''
                }
              </p>

              <!-- Action Buttons -->
              <table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:20px 0;">
                <tr>
                  <td align="center">
                    <table role="presentation" cellpadding="0" cellspacing="0" border="0">
                      <tr>
                        <td style="padding:4px 6px;">
                          <a href="${safePortalUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#4f46e5;color:#ffffff;text-decoration:none;font-weight:700;font-size:13px;padding:12px 24px;border-radius:8px;">
                            Sign In to Portal
                          </a>
                        </td>
                        <td style="padding:4px 6px;">
                          <a href="${safeResetUrl}" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:#ffffff;color:#1e293b;text-decoration:none;font-weight:600;font-size:13px;padding:11px 20px;border-radius:8px;border:1px solid #cbd5e1;">
                            Reset Password
                          </a>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>

              <p style="margin:14px 0 0 0;font-size:12px;color:#64748b;word-break:break-all;">
                Login URL: <a href="${safePortalUrl}" style="color:#4f46e5;text-decoration:underline;">${safePortalUrl}</a>
              </p>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="background-color:#f8fafc;padding:16px 30px;border-top:1px solid #e2e8f0;font-size:11px;color:#94a3b8;text-align:center;">
              OmniCampus University ERP • Administration
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;

  return sendGmailHtmlMessage(
    accessToken,
    cleanTo,
    subject,
    htmlBody,
    'Failed to send account approval email via Gmail.'
  );
}

