export const fmtDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) : '—');
export const fmtDateTime = (d) => (d ? new Date(d).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : '—');
export const isoDate = (d) => (d ? new Date(d).toISOString().slice(0, 10) : '');
export const inr = (n) => `₹${Number(n || 0).toLocaleString('en-IN')}`;

export const CATEGORY_LABELS = { GEN: 'General', SC: 'SC', ST: 'ST', SEBC: 'SEBC', EWS: 'EWS' };
export const EDU_LABELS = { SSC: 'SSC (10th)', HSC: 'HSC (12th)', ITI: 'ITI', DIPLOMA: 'Diploma', GRADUATION: 'Graduation', POST_GRADUATION: 'Post Graduation', MPHIL: 'M.Phil', PHD: 'Ph.D' };
export const GENDER_LABELS = { male: 'Male', female: 'Female', other: 'Other' };
export const MARITAL_LABELS = { unmarried: 'Unmarried', married: 'Married', widow: 'Widow / Widower', divorced: 'Divorced' };

export const STATUS = {
  draft: { label: 'Not confirmed', cls: 'bg-amber-100 text-amber-800' },
  confirmed: { label: 'Confirmed', cls: 'bg-sky-100 text-sky-800' },
  verified: { label: 'Verified', cls: 'bg-emerald-100 text-emerald-800' },
  rejected: { label: 'Rejected', cls: 'bg-rose-100 text-rose-800' },
  pending: { label: 'Fee pending', cls: 'bg-amber-100 text-amber-800' },
  paid: { label: 'Fee paid', cls: 'bg-emerald-100 text-emerald-800' },
  not_required: { label: 'No fee', cls: 'bg-slate-100 text-slate-700' },
  published: { label: 'Published', cls: 'bg-emerald-100 text-emerald-800' },
  closed: { label: 'Closed', cls: 'bg-slate-200 text-slate-700' },
  open: { label: 'Open', cls: 'bg-emerald-100 text-emerald-800' },
  created: { label: 'Started', cls: 'bg-slate-100 text-slate-700' },
  failed: { label: 'Failed', cls: 'bg-rose-100 text-rose-800' },
  refunded: { label: 'Refunded', cls: 'bg-violet-100 text-violet-800' },
};

export const fullName = (p = {}) => [p.surname, p.firstName, p.middleName].filter(Boolean).join(' ');
export const resultText = (e) => (e.resultType === 'cgpa' ? `${e.cgpa} CGPA` : e.resultType === 'grade' ? `Grade ${e.grade}` : `${e.marksObtained}/${e.totalMarks} (${e.percentage}%)`);
export const addressText = (a = {}) => [a.line1, a.line2, a.village, a.taluka && `Ta. ${a.taluka}`, a.district && `Dist. ${a.district}`, a.state, a.pincode].filter(Boolean).join(', ');
