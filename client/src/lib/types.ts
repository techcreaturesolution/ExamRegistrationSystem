// Shapes of the JSON the API returns. Dates arrive as ISO strings.
export type Id = string;
export type ISODate = string;
export type Category = 'GEN' | 'SC' | 'ST' | 'SEBC' | 'EWS';
export type EduLevel = 'SSC' | 'HSC' | 'ITI' | 'DIPLOMA' | 'GRADUATION' | 'POST_GRADUATION' | 'MPHIL' | 'PHD';
export type AppStatus = 'draft' | 'confirmed' | 'verified' | 'rejected' | 'withdrawn';
export type QuestionType = 'text' | 'yesno' | 'select' | 'number';
export interface ExamPost {
  code: string;
  name: string;
  vacancies: number;
}
export interface ExamQuestion {
  key: string;
  label: string;
  type: QuestionType;
  options: string[];
  required: boolean;
}
export type Answer = string | number | boolean;
export type FeeStatus = 'not_required' | 'pending' | 'paid';
export type DocKind = 'photo' | 'signature' | 'thumb' | 'marksheet' | 'certificate';
export type GatewayCode = 'razorpay' | 'payu' | 'ccavenue' | 'demo';

export type StaffRole = 'super' | 'verifier' | 'accounts';
export type Permission = 'exams' | 'verify' | 'fees' | 'candidates' | 'staff' | 'audit';
export const STAFF_ROLE_LABELS: Record<StaffRole, string> = { super: 'Super admin', verifier: 'Verifier', accounts: 'Accounts' };

export interface User {
  id: Id;
  _id?: Id;
  role: 'candidate' | 'admin';
  staffRole?: StaffRole;
  permissions?: Permission[];
  registrationNo?: string;
  name: string;
  email: string;
  mobile?: string;
  dob?: ISODate;
  status: 'active' | 'disabled';
  mobileVerifiedAt?: ISODate;
  emailVerifiedAt?: ISODate;
  lastLoginAt?: ISODate;
  createdAt?: ISODate;
}

export interface AuthResponse {
  token: string;
  user: User;
}

export interface Exam {
  _id: Id;
  advtNo: string;
  title: string;
  department: string;
  postName: string;
  description?: string;
  totalPosts: number;
  applyStart: ISODate;
  applyEnd: ISODate;
  feeLastDate?: ISODate;
  examDate?: ISODate;
  fee: Record<string, number>;
  pwdFeeExempt: boolean;
  femaleFeeExempt: boolean;
  ageMin: number;
  ageMax: number;
  ageAsOn?: ISODate;
  ageRelaxation: Record<string, number>;
  minQualification: EduLevel;
  minPercentage: number;
  domicileRequired: boolean;
  examCenters: string[];
  notificationUrl?: string;
  posts: ExamPost[];
  questions: ExamQuestion[];
  mediums: string[];
  correctionEnd?: ISODate;
  lateFee: number;
  lateFeeLastDate?: ISODate;
  certificateValidFrom?: ISODate;
  consentRequired: boolean;
  consentEnd?: ISODate;
  centerChangeStart?: ISODate;
  centerChangeEnd?: ISODate;
  examTime?: string;
  reportingTime?: string;
  gateCloseTime?: string;
  questionCount?: number;
  marksPerQuestion?: number;
  negativeMarks?: number;
  objectionStart?: ISODate;
  objectionEnd?: ISODate;
  objectionFee?: number;
  normalisation?: 'none' | 'zscore';
  cutoffs?: Partial<Record<Category, number>>;
  vacancies?: Partial<Record<Category, number>>;
  resultPublished?: boolean;
  resultPublishedAt?: ISODate;
  status: 'draft' | 'published' | 'closed';
  callLetterReleased: boolean;
  isOpen?: boolean;
  createdAt?: ISODate;
}

export interface Address {
  line1?: string;
  line2?: string;
  village?: string;
  taluka?: string;
  district?: string;
  state?: string;
  pincode?: string;
}

export interface Personal {
  firstName?: string;
  middleName?: string;
  surname?: string;
  fatherName?: string;
  motherName?: string;
  gender?: 'male' | 'female' | 'other';
  dob?: ISODate;
  maritalStatus?: string;
  nationality?: string;
  category?: Category;
  casteCertificateNo?: string;
  casteCertificateDate?: ISODate;
  nclCertificateNo?: string;
  nclCertificateDate?: ISODate;
  isWidow?: boolean;
  isGovtEmployee?: boolean;
  govtDepartment?: string;
  isSportsperson?: boolean;
  sportsLevel?: string;
  aadhaarLast4?: string;
  isPwD?: boolean;
  disabilityType?: string;
  disabilityPercent?: number;
  isExServiceman?: boolean;
  isDomicile?: boolean;
  domicileState?: string;
  identificationMark?: string;
  idProofType?: string;
  idProofNumber?: string;
  alternateMobile?: string;
}

export interface Education {
  _id?: Id;
  level: EduLevel;
  courseName?: string;
  subject?: string;
  boardUniversity?: string;
  institute?: string;
  seatNo?: string;
  passingMonth?: number;
  passingYear?: number;
  resultType: 'percentage' | 'cgpa' | 'grade';
  marksObtained?: number;
  totalMarks?: number;
  percentage?: number;
  cgpa?: number;
  grade?: string;
  attempts?: number;
  marksheet?: Id;
}

export interface Experience {
  _id?: Id;
  employer?: string;
  designation?: string;
  employerType?: string;
  fromDate?: ISODate;
  toDate?: ISODate;
  currentlyWorking?: boolean;
  duties?: string;
}

export interface Profile {
  _id: Id;
  user: Id;
  personal: Personal;
  address: { correspondence?: Address; permanentSameAsCorrespondence?: boolean; permanent?: Address };
  education: Education[];
  experience: Experience[];
  documents: Partial<Record<'photo' | 'signature' | 'thumb', Id>>;
  declarationAccepted?: boolean;
}

export interface DocMeta {
  id: Id;
  kind: DocKind;
  originalName?: string;
  mime: string;
  size: number;
  width?: number;
  height?: number;
  createdAt?: ISODate;
}

export interface Gap {
  section: string;
  field: string;
  message: string;
}

export interface ProfilePayload {
  profile: Profile;
  documents: Record<Id, DocMeta>;
  gaps: Gap[];
  submittedApplications: number;
}

export interface Snapshot {
  questions?: Pick<ExamQuestion, 'key' | 'label' | 'type'>[];
  personal: Personal;
  address: Profile['address'];
  education: Education[];
  experience: Experience[];
  documents: Partial<Record<'photo' | 'signature' | 'thumb', Id>>;
  docIds?: Id[];
  email?: string;
  mobile?: string;
  registrationNo?: string;
  user?: Pick<User, 'name' | 'registrationNo' | 'email' | 'mobile'>;
}

export interface Eligibility {
  eligible: boolean;
  age: number | null;
  relaxation?: number;
  maxAgeAllowed?: number;
  fee: number;
  reasons: string[];
}

export interface Application {
  _id: Id;
  user: Id | User;
  exam: Exam;
  applicationNo: string;
  confirmationNo?: string;
  status: AppStatus;
  category?: Category;
  preferredCenter?: string;
  postCode?: string;
  postName?: string;
  medium?: string;
  answers?: Record<string, Answer>;
  consent?: { given?: boolean; at?: ISODate };
  corrections?: number;
  correctedAt?: ISODate;
  withdrawnAt?: ISODate;
  withdrawReason?: string;
  lateFee?: number;
  feeAmount: number;
  feeStatus: FeeStatus;
  challanNo?: string;
  paymentMode?: 'challan' | 'online';
  paymentRef?: string;
  paidAt?: ISODate;
  snapshot?: Snapshot;
  eligibility?: Eligibility;
  confirmedAt?: ISODate;
  verifiedAt?: ISODate;
  verifiedBy?: Id | Pick<User, 'name'>;
  remarks?: string;
  rollNo?: string;
  center?: Id;
  seatNo?: number;
  centerOverflow?: boolean;
  centerChanges?: number;
  examCenter?: string;
  examCenterAddress?: string;
  reportingTime?: string;
  createdAt?: ISODate;
}

export interface Center {
  _id: Id;
  code: string;
  name: string;
  address?: string;
  city: string;
  district: string;
  capacity: number;
  order: number;
  active: boolean;
}

export interface Payment {
  _id: Id;
  application: Id;
  provider: GatewayCode;
  orderId: string;
  paymentId?: string;
  amount: number;
  currency: string;
  status: 'created' | 'paid' | 'failed' | 'refunded';
  error?: string;
  paidAt?: ISODate;
  lastCheckedAt?: ISODate;
  refundId?: string;
  refundReason?: string;
  refundedAt?: ISODate;
  createdAt?: ISODate;
}

export interface UploadRule {
  mimes: string[];
  maxKb: number;
  minW?: number;
  minH?: number;
  maxW?: number;
  maxH?: number;
  ratio?: [number, number];
  hint?: string;
}

export interface Meta {
  orgName: string;
  captchaEnabled: boolean;
  categories: { code: Category; label: string }[];
  eduLevels: { code: EduLevel; label: string }[];
  uploadRules: Record<DocKind, UploadRule>;
  features: {
    otpChannels: ('sms' | 'email')[];
    payment: GatewayCode | null;
    gateways: { code: GatewayCode; label: string }[];
    sms: string;
    mail: string;
  };
}

export interface OtpIssued {
  channel: 'sms' | 'email';
  sentTo: string;
  devCode?: string;
  expiresAt?: ISODate;
}

export interface Paged<T> {
  items?: T[];
  total: number;
  page: number;
  pages: number;
}

export interface StatusResult {
  applicationNo: string;
  confirmationNo?: string;
  status: AppStatus;
  feeStatus: FeeStatus;
  feeAmount: number;
  remarks?: string;
  rollNo?: string;
  candidateName: string;
  registrationNo?: string;
  exam?: Pick<Exam, '_id' | 'advtNo' | 'title' | 'postName' | 'examDate' | 'callLetterReleased'>;
}

export interface VerifiedDocument {
  applicationNo: string;
  confirmationNo?: string;
  candidateName: string;
  dob?: ISODate;
  category?: Category;
  status: AppStatus;
  feeStatus: FeeStatus;
  feeAmount: number;
  paymentRef?: string;
  rollNo?: string;
  examCenter?: string;
  exam: Partial<Pick<Exam, 'advtNo' | 'title' | 'postName' | 'examDate'>>;
  result?: { absent?: boolean; score?: number; rank?: number; categoryRank?: number; qualified?: boolean; cutoff?: number };
}

export interface ApplicationDetail {
  application: Application;
  live?: { eligibility: Eligibility; gaps: Gap[] };
}

export type AdminApplication = Omit<Application, 'user' | 'verifiedBy'> & { user: User; verifiedBy?: Pick<User, 'name'> };

export type AdminExam = Exam & { applications: { total: number; confirmed: number } };

export interface AdminStats {
  candidates: number;
  exams: number;
  applications: Partial<Record<AppStatus, number>>;
  fees: Partial<Record<FeeStatus, { count: number; amount: number }>>;
  perExam: { examId: Id; advtNo: string; title: string; status: Exam['status']; counts: Partial<Record<AppStatus, number>> }[];
}

export interface AdminApplicationList {
  total: number;
  page: number;
  limit: number;
  applications: AdminApplication[];
}

export type CandidateRow = User & { profileComplete: boolean };

export interface CandidateList {
  total: number;
  page: number;
  limit: number;
  candidates: CandidateRow[];
}

export interface CandidateDetailData {
  user: User;
  profile: Profile | null;
  gaps: Gap[];
  applications: Application[];
}

export interface CountAmount {
  count: number;
  amount: number;
}

export interface FeeReport {
  byStatus: Record<string, CountAmount>;
  byMode: Record<string, CountAmount>;
  byCategory: Record<string, CountAmount>;
  byDay: { date: string; count: number; amount: number }[];
  byExam: { examId: Id; advtNo: string; title: string; count: number; paid: number; pending: number }[];
  gateway: { provider: GatewayCode; status: Payment['status']; count: number; amount: number }[];
  reconciliation: {
    onlineWithoutPayment: { _id: Id; applicationNo: string; feeAmount: number; paymentRef?: string }[];
    unmatchedPayments: { _id: Id; applicationId: Id; applicationNo: string; provider: GatewayCode; orderId: string; paymentId?: string; amount: number; status: string; paidAt?: ISODate }[];
  };
}

export interface ImportResult {
  dryRun: boolean;
  total: number;
  summary: Record<string, number>;
  results: { line: number; challanNo: string; amount: string; bankRef: string; result?: string; applicationNo?: string }[];
}

export interface AuditEntry {
  _id: Id;
  actor?: Id;
  actorName?: string;
  actorRole?: string;
  action: string;
  entity: string;
  entityId?: string;
  summary?: string;
  changes?: unknown;
  ip?: string;
  createdAt: ISODate;
}

export interface Objection {
  _id: Id;
  questionNo: number;
  keyAnswer: string;
  claimed: string;
  reason: string;
  fee: number;
  feeStatus: 'not_required' | 'pending' | 'paid' | 'refunded';
  status: 'pending' | 'accepted' | 'rejected';
  response?: string;
  application?: { applicationNo: string; rollNo?: string };
  createdAt?: ISODate;
}

export interface ResultCard {
  _id?: Id;
  rollNo: string;
  name: string;
  category?: Category;
  shift?: string;
  absent: boolean;
  correct?: number;
  wrong?: number;
  blank?: number;
  raw?: number;
  normalised?: number;
  score?: number;
  rank?: number;
  categoryRank?: number;
  qualified: boolean;
  cutoff?: number;
}

export interface ResultsInfo {
  keys: Partial<Record<'provisional' | 'final', { publishedAt: ISODate; questions: number }>>;
  objection: { open: boolean; start?: ISODate; end?: ISODate; fee: number };
  objections: Objection[];
  result: ResultCard | null;
}
