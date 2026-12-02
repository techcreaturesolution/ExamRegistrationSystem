import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import SecureImage from '../../components/SecureImage';
import { Alert, Badge, Empty, Spinner, Stat } from '../../components/ui';
import { api, errorMessage } from '../../lib/api';
import { useAuth } from '../../lib/auth';
import { fmtDate } from '../../lib/format';
import type { Application, Exam, ProfilePayload } from '../../lib/types';

export default function Dashboard() {
  const { user } = useAuth();
  const [data, setData] = useState<{ profile: ProfilePayload; apps: Application[]; open: Exam[] } | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    Promise.all([api.get('/profile'), api.get('/applications'), api.get('/public/exams?open=1')])
      .then(([p, a, e]) => setData({ profile: p.data, apps: a.data.applications, open: e.data.exams }))
      .catch((err) => setError(errorMessage(err)));
  }, []);
  if (error) return <Alert>{error}</Alert>;
  if (!data) return <Spinner />;
  const { profile, apps, open } = data;
  const sections = ['personal', 'address', 'education', 'documents'];
  const done = sections.filter((s) => !profile.gaps.some((g) => g.section === s)).length;
  const appliedIds = new Set(apps.map((a) => a.exam?._id));
  return (
    <div className="space-y-6">
      <div className="card flex flex-wrap items-center gap-5">
        <SecureImage id={profile.profile.documents?.photo} alt="Photo" className="h-28 w-24 rounded border border-slate-200" placeholder="No photo" />
        <div className="flex-1">
          <h1 className="h1">{user?.name}</h1>
          <div className="text-sm text-slate-600">
            OTR No. <b className="font-mono">{user?.registrationNo}</b> · {user?.email} · {user?.mobile}
          </div>
          <div className="mt-3 h-2 w-full max-w-md rounded-full bg-slate-100">
            <div className="h-2 rounded-full bg-emerald-500" style={{ width: `${(done / sections.length) * 100}%` }} />
          </div>
          <div className="mt-1 text-xs text-slate-500">
            Profile {done}/{sections.length} sections complete
          </div>
        </div>
        <Link to="/profile" className="btn-primary">
          {profile.gaps.length ? 'Complete profile' : 'View / edit profile'}
        </Link>
      </div>
      {profile.gaps.length > 0 && (
        <Alert kind="warn">
          <b>Before you can confirm an application:</b> {profile.gaps.slice(0, 6).map((g) => g.message).join('; ')}
          {profile.gaps.length > 6 && ` and ${profile.gaps.length - 6} more`}
        </Alert>
      )}
      <div className="grid gap-4 md:grid-cols-4">
        <Stat label="Applications" value={apps.length} />
        <Stat label="Confirmed" value={apps.filter((a) => a.status !== 'draft').length} />
        <Stat label="Fee pending" value={apps.filter((a) => a.status !== 'draft' && a.feeStatus === 'pending').length} tone="text-amber-600" />
        <Stat label="Call letters" value={apps.filter((a) => a.rollNo && a.exam?.callLetterReleased).length} tone="text-emerald-600" />
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="card">
          <div className="h2 mb-3">My applications</div>
          {apps.length === 0 ? (
            <Empty>You have not applied yet.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {apps.map((a) => (
                <li key={a._id} className="flex items-center gap-3 py-2">
                  <div className="flex-1">
                    <Link to={`/applications/${a._id}`} className="link">
                      {a.exam?.title}
                    </Link>
                    <div className="text-xs text-slate-500">
                      {a.exam?.advtNo} · App. No. {a.applicationNo}
                    </div>
                  </div>
                  <Badge status={a.status} />
                </li>
              ))}
            </ul>
          )}
        </div>
        <div className="card">
          <div className="h2 mb-3">Open advertisements</div>
          {open.length === 0 ? (
            <Empty>No advertisement is open right now.</Empty>
          ) : (
            <ul className="divide-y divide-slate-100">
              {open.map((e) => (
                <li key={e._id} className="flex items-center gap-3 py-2">
                  <div className="flex-1">
                    <div className="font-medium">{e.title}</div>
                    <div className="text-xs text-slate-500">
                      {e.advtNo} · Last date {fmtDate(e.applyEnd)}
                    </div>
                  </div>
                  <Link to={`/exams/${e._id}`} className="btn-secondary btn-sm">
                    {appliedIds.has(e._id) ? 'Applied' : 'Apply'}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
