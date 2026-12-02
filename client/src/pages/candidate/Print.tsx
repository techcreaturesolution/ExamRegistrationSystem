import { useEffect, useState, type ReactElement } from 'react';
import { useParams } from 'react-router-dom';
import SecureImage from '../../components/SecureImage';
import { Alert, Spinner } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { useMeta } from '../../lib/meta';
import { addressText, CATEGORY_LABELS, EDU_LABELS, fmtDate, fmtDateTime, fullName, GENDER_LABELS, inr, MARITAL_LABELS, resultText } from '../../lib/format';
import type { Application, Education, Exam, Experience, Snapshot } from '../../lib/types';

// Printed sheets are only rendered for confirmed applications, which always carry a snapshot.
export type PrintableApp = Application & { snapshot: Snapshot };
interface SheetProps {
  app: PrintableApp;
}

const yn = (v: unknown) => (v ? 'Yes' : 'No');

function SheetHeader({ title, exam }: { title: string; exam: Exam }) {
  const meta = useMeta();
  return (
    <div className="mb-4 border-b-2 border-black pb-2 text-center">
      <div className="text-lg font-bold uppercase">{meta?.orgName || 'Examination Board'}</div>
      <div className="text-sm">
        {exam.title} · Advt. No. {exam.advtNo}
      </div>
      <div className="mt-1 text-base font-bold underline">{title}</div>
    </div>
  );
}

function Images({ docs, compact = false }: { docs: Snapshot['documents']; compact?: boolean }) {
  const cls = compact ? 'h-28 w-24' : 'h-36 w-28';
  return (
    <div className="flex flex-col items-center gap-2">
      <SecureImage id={docs?.photo} alt="Photograph" className={`${cls} border border-black`} />
      <SecureImage id={docs?.signature} alt="Signature" className="h-10 w-28 border border-black" />
      {!compact && (
        <>
          <SecureImage id={docs?.thumb} alt="Thumb impression" className="h-24 w-20 border border-black" />
          <div className="text-[10px]">Thumb impression</div>
        </>
      )}
    </div>
  );
}

export function ApplicationSheet({ app }: SheetProps) {
  const s = app.snapshot;
  const p = s.personal || {};
  const corr = s.address?.correspondence || {};
  const perm = s.address?.permanentSameAsCorrespondence ? corr : s.address?.permanent || {};
  return (
    <div className="sheet">
      <SheetHeader title="Application Form" exam={app.exam} />
      <div className="flex gap-4">
        <table className="flex-1">
          <tbody>
            <tr>
              <th>Confirmation No.</th>
              <td className="font-mono text-base font-bold">{app.confirmationNo}</td>
              <th>Application No.</th>
              <td className="font-mono">{app.applicationNo}</td>
            </tr>
            <tr>
              <th>OTR No.</th>
              <td className="font-mono">{s.user?.registrationNo}</td>
              <th>Post</th>
              <td>{app.postName || app.exam.postName}</td>
            </tr>
            <tr>
              <th>Candidate name</th>
              <td colSpan={3} className="font-bold uppercase">
                {fullName(p)}
              </td>
            </tr>
            <tr>
              <th>Father / Husband</th>
              <td>{p.fatherName}</td>
              <th>Mother</th>
              <td>{p.motherName}</td>
            </tr>
            <tr>
              <th>Date of birth</th>
              <td>{fmtDate(p.dob)}</td>
              <th>Gender</th>
              <td>{GENDER_LABELS[p.gender ?? '']}</td>
            </tr>
            <tr>
              <th>Category</th>
              <td>
                {CATEGORY_LABELS[p.category ?? '']}
                {p.casteCertificateNo && ` (${p.casteCertificateNo})`}
              </td>
              <th>Marital status</th>
              <td>{MARITAL_LABELS[p.maritalStatus ?? '']}</td>
            </tr>
            <tr>
              <th>PwD</th>
              <td>
                {yn(p.isPwD)}
                {p.isPwD && ` – ${p.disabilityType} ${p.disabilityPercent ? `${p.disabilityPercent}%` : ''}`}
              </td>
              <th>Ex-serviceman</th>
              <td>{yn(p.isExServiceman)}</td>
            </tr>
            <tr>
              <th>Domicile</th>
              <td>{p.isDomicile ? p.domicileState || 'Yes' : 'No'}</td>
              <th>Nationality</th>
              <td>{p.nationality}</td>
            </tr>
            <tr>
              <th>Mobile</th>
              <td>{s.user?.mobile}</td>
              <th>Email</th>
              <td className="break-all">{s.user?.email}</td>
            </tr>
            <tr>
              <th>Identification mark</th>
              <td>{p.identificationMark}</td>
              <th>ID proof</th>
              <td>{[p.idProofType, p.idProofNumber].filter(Boolean).join(': ')}</td>
            </tr>
          </tbody>
        </table>
        <Images docs={s.documents} />
      </div>
      <table className="mt-3">
        <tbody>
          <tr>
            <th className="w-40">Correspondence address</th>
            <td>{addressText(corr)}</td>
          </tr>
          <tr>
            <th>Permanent address</th>
            <td>{addressText(perm)}</td>
          </tr>
        </tbody>
      </table>
      <div className="mt-3 font-bold">Educational qualification</div>
      <table>
        <thead>
          <tr>
            <th>Exam</th>
            <th>Course / Subject</th>
            <th>Board / University</th>
            <th>Seat No.</th>
            <th>Passing</th>
            <th>Result</th>
            <th>Marksheet</th>
          </tr>
        </thead>
        <tbody>
          {s.education.map((e: Education) => (
            <tr key={e._id}>
              <td>{EDU_LABELS[e.level ?? '']}</td>
              <td>{[e.courseName, e.subject].filter(Boolean).join(' – ')}</td>
              <td>{e.boardUniversity}</td>
              <td>{e.seatNo}</td>
              <td>
                {e.passingMonth ? `${String(e.passingMonth).padStart(2, '0')}/` : ''}
                {e.passingYear}
              </td>
              <td>{resultText(e)}</td>
              <td>{e.marksheet ? 'Uploaded' : '—'}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {s.experience?.length > 0 && (
        <>
          <div className="mt-3 font-bold">Experience</div>
          <table>
            <thead>
              <tr>
                <th>Employer</th>
                <th>Designation</th>
                <th>Type</th>
                <th>From</th>
                <th>To</th>
              </tr>
            </thead>
            <tbody>
              {s.experience.map((x: Experience) => (
                <tr key={x._id}>
                  <td>{x.employer}</td>
                  <td>{x.designation}</td>
                  <td>{x.employerType?.replace('_', '-')}</td>
                  <td>{fmtDate(x.fromDate)}</td>
                  <td>{x.currentlyWorking ? 'Till date' : fmtDate(x.toDate)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      {(app.medium || (s.questions || app.exam.questions || []).some((q) => app.answers?.[q.key] !== undefined)) && (
        <>
          <div className="mt-3 font-bold">Advertisement-specific details</div>
          <table>
            <tbody>
              {app.medium && (
                <tr>
                  <th className="w-1/2">Exam medium</th>
                  <td>{app.medium}</td>
                </tr>
              )}
              {(s.questions || app.exam.questions || [])
                .filter((q) => app.answers?.[q.key] !== undefined)
                .map((q) => {
                  const v = app.answers?.[q.key];
                  return (
                    <tr key={q.key}>
                      <th className="w-1/2">{q.label}</th>
                      <td>{typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v)}</td>
                    </tr>
                  );
                })}
            </tbody>
          </table>
        </>
      )}
      <table className="mt-3">
        <tbody>
          <tr>
            <th>Preferred centre</th>
            <td>{app.preferredCenter || '—'}</td>
            <th>Fee</th>
            <td>
              {inr(app.feeAmount)} ({app.feeStatus.replace('_', ' ')})
            </td>
            <th>Confirmed on</th>
            <td>{fmtDateTime(app.confirmedAt)}</td>
          </tr>
        </tbody>
      </table>
      <p className="mt-4 text-xs">I hereby declare that all the information given in this application is true, complete and correct to the best of my knowledge and belief. I understand that if any information is found false or incorrect, my candidature is liable to be cancelled.</p>
      <div className="mt-8 flex justify-between text-xs">
        <div>Place: ____________ Date: ____________</div>
        <div className="text-center">
          <SecureImage id={s.documents?.signature} alt="Signature" className="mx-auto h-10 w-28" />
          Signature of candidate
        </div>
      </div>
    </div>
  );
}

function ChallanCopy({ app, copy }: SheetProps & { copy: string }) {
  const s = app.snapshot;
  return (
    <div className="min-w-0 border border-dashed border-black p-2">
      <div className="mb-1 text-center text-xs font-bold uppercase">{copy}</div>
      <table className="challan-table">
        <tbody>
          <tr>
            <th>Challan No.</th>
            <td className="font-mono">{app.challanNo}</td>
          </tr>
          <tr>
            <th>Advt. No.</th>
            <td>{app.exam.advtNo}</td>
          </tr>
          <tr>
            <th>Confirmation No.</th>
            <td className="font-mono">{app.confirmationNo}</td>
          </tr>
          <tr>
            <th>Name</th>
            <td>{fullName(s.personal)}</td>
          </tr>
          <tr>
            <th>Category</th>
            <td>{CATEGORY_LABELS[app.category ?? '']}</td>
          </tr>
          <tr>
            <th>Amount</th>
            <td className="font-bold">{inr(app.feeAmount)}</td>
          </tr>
          <tr>
            <th>Last date</th>
            <td>{fmtDate(app.exam.feeLastDate || app.exam.applyEnd)}</td>
          </tr>
          <tr>
            <th>Bank ref. / Date</th>
            <td className="h-8" />
          </tr>
        </tbody>
      </table>
      <div className="mt-6 text-right text-[10px]">Cashier signature &amp; stamp</div>
    </div>
  );
}

export function ChallanSheet({ app }: SheetProps) {
  return (
    <div className="sheet">
      <SheetHeader title="Fee Payment Challan" exam={app.exam} />
      <div className="grid grid-cols-3 gap-3 text-xs">
        {['Bank copy', 'Office copy', 'Candidate copy'].map((c) => (
          <ChallanCopy key={c} app={app} copy={c} />
        ))}
      </div>
      <p className="mt-3 text-xs">Status: {app.feeStatus === 'paid' ? `Fee received${app.paymentMode === 'online' ? ' online' : ''} (ref. ${app.paymentRef}, ${fmtDate(app.paidAt)})` : 'Fee not received yet.'}</p>
    </div>
  );
}

export function CallLetterSheet({ app }: SheetProps) {
  const s = app.snapshot;
  return (
    <div className="sheet">
      <SheetHeader title="Call Letter / Hall Ticket" exam={app.exam} />
      <div className="flex gap-4">
        <table className="flex-1">
          <tbody>
            <tr>
              <th>Roll No.</th>
              <td className="font-mono text-xl font-bold">{app.rollNo}</td>
            </tr>
            <tr>
              <th>Candidate name</th>
              <td className="font-bold uppercase">{fullName(s.personal)}</td>
            </tr>
            <tr>
              <th>Confirmation No.</th>
              <td className="font-mono">{app.confirmationNo}</td>
            </tr>
            <tr>
              <th>Date of birth</th>
              <td>{fmtDate(s.personal.dob)}</td>
            </tr>
            <tr>
              <th>Category / Gender</th>
              <td>
                {CATEGORY_LABELS[app.category ?? '']} / {GENDER_LABELS[s.personal.gender ?? '']}
              </td>
            </tr>
            <tr>
              <th>Post</th>
              <td>{app.postName || app.exam.postName}</td>
            </tr>
            <tr>
              <th>Exam date</th>
              <td>{fmtDate(app.exam.examDate)}</td>
            </tr>
            <tr>
              <th>Reporting time</th>
              <td>{app.reportingTime || '—'}</td>
            </tr>
            <tr>
              <th>Exam centre</th>
              <td>
                <b>{app.examCenter}</b>
                {app.examCenterAddress && <div>{app.examCenterAddress}</div>}
              </td>
            </tr>
          </tbody>
        </table>
        <Images docs={s.documents} />
      </div>
      <div className="mt-4 text-xs">
        <b>Instructions:</b>
        <ol className="ml-5 list-decimal">
          <li>Bring this call letter and an original photo ID proof to the exam centre.</li>
          <li>Report at the centre before the reporting time; late entry is not allowed.</li>
          <li>Mobile phones, calculators and electronic devices are not allowed in the exam hall.</li>
          <li>Candidature is provisional and subject to verification of original documents.</li>
        </ol>
      </div>
      <div className="mt-10 grid grid-cols-2 gap-8 text-center text-xs">
        <div>
          <div className="h-10 border-b border-black" />
          Candidate signature (in front of invigilator)
        </div>
        <div>
          <div className="h-10 border-b border-black" />
          Invigilator signature
        </div>
      </div>
    </div>
  );
}

const SHEETS: Record<string, (p: SheetProps) => ReactElement> = { application: ApplicationSheet, challan: ChallanSheet, 'call-letter': CallLetterSheet };

export function PrintPage() {
  const { type, id } = useParams();
  const { user } = useAuth();
  const [app, setApp] = useState<Application | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const url = user?.role === 'admin' ? `/admin/applications/${id}` : type === 'call-letter' ? `/applications/${id}/call-letter` : type === 'challan' ? `/applications/${id}?challan=1` : `/applications/${id}`;
    api
      .get(url)
      .then((r) => setApp(r.data.application))
      .catch((e) => setError(errorMessage(e)));
  }, [id, type, user?.role]);
  const Sheet = SHEETS[type ?? ''];
  if (!Sheet) return <Alert>Unknown document</Alert>;
  if (error) return <Alert>{error}</Alert>;
  if (!app) return <Spinner />;
  if (!app.snapshot) return <Alert>This application is not confirmed yet, so it cannot be printed.</Alert>;
  if (type === 'call-letter' && !app.rollNo) return <Alert>Roll number is not assigned yet.</Alert>;
  return (
    <div className="space-y-4">
      <div className="no-print flex justify-end gap-2">
        <button className="btn-secondary" onClick={() => history.back()}>
          Back
        </button>
        <button className="btn-primary" onClick={() => window.print()}>
          Print / Save as PDF
        </button>
      </div>
      <Sheet app={app as PrintableApp} />
    </div>
  );
}
