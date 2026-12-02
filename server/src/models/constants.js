export const ROLES = { CANDIDATE: 'candidate', ADMIN: 'admin' };

export const CATEGORIES = ['GEN', 'SC', 'ST', 'SEBC', 'EWS'];
export const CATEGORY_LABELS = { GEN: 'General', SC: 'Scheduled Caste', ST: 'Scheduled Tribe', SEBC: 'SEBC / OBC', EWS: 'Economically Weaker Section' };
export const GENDERS = ['male', 'female', 'other'];
export const MARITAL = ['unmarried', 'married', 'widow', 'divorced'];

// Ordered from lowest to highest so eligibility can compare ranks.
export const EDU_LEVELS = ['SSC', 'HSC', 'ITI', 'DIPLOMA', 'GRADUATION', 'POST_GRADUATION', 'MPHIL', 'PHD'];
export const EDU_LABELS = {
  SSC: 'SSC (10th)',
  HSC: 'HSC (12th)',
  ITI: 'ITI',
  DIPLOMA: 'Diploma',
  GRADUATION: 'Graduation',
  POST_GRADUATION: 'Post Graduation',
  MPHIL: 'M.Phil',
  PHD: 'Ph.D',
};
export const RESULT_TYPES = ['percentage', 'cgpa', 'grade'];

export const DOC_KINDS = ['photo', 'signature', 'thumb', 'marksheet', 'certificate'];

export const EXAM_STATUS = ['draft', 'published', 'closed'];
export const APP_STATUS = ['draft', 'confirmed', 'verified', 'rejected'];
export const FEE_STATUS = ['not_required', 'pending', 'paid'];
