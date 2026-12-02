import { useCan } from '../../lib/auth';
import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import SecureImage from '../../components/SecureImage';
import { Alert, Badge, Row, Spinner } from '../../components/ui';
import { api, errorMessage, openFile } from '../../lib/api';
import { addressText, CATEGORY_LABELS, EDU_LABELS, fmtDate, fullName, GENDER_LABELS, resultText } from '../../lib/format';
import type { CandidateDetailData } from '../../lib/types';

export default function CandidateDetail() {
  const can = useCan();
  const { id } = useParams();
  const [d, setD] = useState<CandidateDetailData | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(
    () =>
      api
        .get(`/admin/candidates/${id}`)
        .then((r) => setD(r.data))
        .catch((e) => setError(errorMessage(e))),
    [id],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (!d) return error ? <Alert>{error}</Alert> : <Spinner />;
  const p = d.profile?.personal || {};
  const docs = d.profile?.documents || {};
  async function toggle() {
    try {
      await api.patch(`/admin/candidates/${id}/status`, { status: d!.user.status === 'active' ? 'disabled' : 'active' });
      load();
    } catch (e) {
      setError(errorMessage(e));
    }
  }
  return (
    <div className="space-y-4">
      <Alert>{error}</Alert>
      <div className="card flex flex-wrap gap-6">
        <div className="flex gap-3">
          <SecureImage id={docs.photo} alt="Photo" className="h-36 w-28 border" />
          <div className="flex flex-col gap-2">
            <SecureImage id={docs.signature} alt="Signature" className="h-12 w-36 border" />
            <SecureImage id={docs.thumb} alt="Thumb" className="h-20 w-16 border" />
          </div>
        </div>
        <div className="min-w-[280px] flex-1">
          <div className="flex items-center justify-between">
            <h1 className="h1">{fullName(p) || d.user.name}</h1>
            {can('candidates') && (
              <button className={d.user.status === 'active' ? 'btn-danger btn-sm' : 'btn-success btn-sm'} onClick={toggle}>
                {d.user.status === 'active' ? 'Disable login' : 'Enable login'}
              </button>
            )}
          </div>
          <Row label="OTR No.">{d.user.registrationNo}</Row>
          <Row label="Contact">
            {d.user.email} · {d.user.mobile}
          </Row>
          <Row label="DOB / Gender">
            {fmtDate(p.dob)} · {GENDER_LABELS[p.gender ?? '']}
          </Row>
          <Row label="Category">{CATEGORY_LABELS[p.category ?? '']}</Row>
          <Row label="Father / Mother">{[p.fatherName, p.motherName].filter(Boolean).join(' / ')}</Row>
          <Row label="Address">{addressText(d.profile?.address?.correspondence)}</Row>
          {d.gaps.length > 0 && <Row label="Pending">{d.gaps.map((g) => g.message).join('; ')}</Row>}
        </div>
      </div>
      <div className="card">
        <div className="h2 mb-2">Education</div>
        <table className="table">
          <tbody>
            {(d.profile?.education || []).map((e) => (
              <tr key={e._id}>
                <td>{EDU_LABELS[e.level ?? '']}</td>
                <td>{e.boardUniversity}</td>
                <td>{e.passingYear}</td>
                <td>{resultText(e)}</td>
                <td>
                  {e.marksheet ? (
                    <button className="link" onClick={() => openFile(e.marksheet!).catch((err) => setError(errorMessage(err)))}>
                      Marksheet
                    </button>
                  ) : (
                    '—'
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="card">
        <div className="h2 mb-2">Applications</div>
        <table className="table">
          <tbody>
            {d.applications.map((a) => (
              <tr key={a._id}>
                <td className="font-mono text-xs">{a.applicationNo}</td>
                <td>
                  {a.exam?.advtNo} – {a.exam?.title}
                </td>
                <td>
                  <Badge status={a.status} />
                </td>
                <td>
                  <Link className="link" to={`/admin/applications/${a._id}`}>
                    Open
                  </Link>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
