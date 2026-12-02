export const ROLES = { CANDIDATE: 'candidate', ADMIN: 'admin' } as const;
export type Role = (typeof ROLES)[keyof typeof ROLES];

/** Staff roles for admin accounts. Accounts without one (created before roles existed) are super admins. */
export const STAFF_ROLES = ['super', 'verifier', 'accounts'] as const;
export type StaffRole = (typeof STAFF_ROLES)[number];
export const STAFF_ROLE_LABELS: Record<StaffRole, string> = { super: 'Super admin', verifier: 'Verifier', accounts: 'Accounts' };
export const PERMISSIONS = ['exams', 'verify', 'fees', 'candidates', 'staff', 'audit'] as const;
export type Permission = (typeof PERMISSIONS)[number];
export const ROLE_PERMISSIONS: Record<StaffRole, readonly Permission[]> = {
  super: PERMISSIONS,
  verifier: ['verify'],
  accounts: ['fees'],
};

export const CATEGORIES = ['GEN', 'SC', 'ST', 'SEBC', 'EWS'] as const;
export type Category = (typeof CATEGORIES)[number];
export const CATEGORY_LABELS: Record<string, string> = { GEN: 'General', SC: 'Scheduled Caste', ST: 'Scheduled Tribe', SEBC: 'SEBC / OBC', EWS: 'Economically Weaker Section' };
export const QUESTION_TYPES = ['text', 'yesno', 'select', 'number'] as const;
export const SPORTS_LEVELS = ['district', 'state', 'national', 'international'] as const;
export const GENDERS = ['male', 'female', 'other'] as const;
export const MARITAL = ['unmarried', 'married', 'widow', 'divorced'] as const;

// Ordered from lowest to highest so eligibility can compare ranks.
export const EDU_LEVELS = ['SSC', 'HSC', 'ITI', 'DIPLOMA', 'GRADUATION', 'POST_GRADUATION', 'MPHIL', 'PHD'] as const;
export type EduLevel = (typeof EDU_LEVELS)[number];
export const EDU_LABELS: Record<string, string> = {
  SSC: 'SSC (10th)',
  HSC: 'HSC (12th)',
  ITI: 'ITI',
  DIPLOMA: 'Diploma',
  GRADUATION: 'Graduation',
  POST_GRADUATION: 'Post Graduation',
  MPHIL: 'M.Phil',
  PHD: 'Ph.D',
};
export const eduRank = (level: string | null | undefined): number => (EDU_LEVELS as readonly string[]).indexOf(level ?? '');
export const RESULT_TYPES = ['percentage', 'cgpa', 'grade'] as const;

export const DOC_KINDS = ['photo', 'signature', 'thumb', 'marksheet', 'certificate'] as const;
export type DocKind = (typeof DOC_KINDS)[number];

export const EXAM_STATUS = ['draft', 'published', 'closed'] as const;
export const APP_STATUS = ['draft', 'confirmed', 'verified', 'rejected', 'withdrawn'] as const;
export type AppStatus = (typeof APP_STATUS)[number];
export const FEE_STATUS = ['not_required', 'pending', 'paid'] as const;
export type FeeStatus = (typeof FEE_STATUS)[number];

export const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === 'string' && (list as readonly string[]).includes(v);
