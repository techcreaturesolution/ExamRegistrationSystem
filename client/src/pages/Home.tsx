import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Badge, Empty, Spinner } from '../components/ui';
import { api, errorMessage } from '../lib/api';
import { useAuth } from '../lib/auth';
import { EDU_LABELS, fmtDate } from '../lib/format';
import type { Exam } from '../lib/types';

export default function Home() {
  const { user } = useAuth();
  const [exams, setExams] = useState<Exam[] | null>(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('open');
  useEffect(() => {
    api
      .get('/public/exams')
      .then((r) => setExams(r.data.exams))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  const shown = (exams || []).filter((e) => (tab === 'open' ? e.isOpen : !e.isOpen));
  return (
    <div className="space-y-6">
      {!user && (
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ['1. One Time Registration', 'Register once with your name, email, mobile and date of birth to get your OTR number.', '/register', 'Register now'],
            ['2. Complete your profile', 'Fill personal, address, education details with marksheets and upload photograph, signature and thumb impression.', '/login', 'Login'],
            ['3. Apply & confirm', 'Apply for an open advertisement, confirm the application, pay the fee and print your application.', '/status', 'Check status'],
          ].map(([t, d, to, cta]) => (
            <div key={t} className="card">
              <div className="h2">{t}</div>
              <p className="mt-1 text-sm text-slate-600">{d}</p>
              <Link to={to} className="link mt-3 inline-block text-sm">
                {cta} →
              </Link>
            </div>
          ))}
        </div>
      )}
      <div className="card p-0">
        <div className="flex items-center gap-2 border-b border-slate-200 px-5 py-3">
          <h1 className="h2 mr-auto">Advertisements</h1>
          {[
            ['open', 'Currently open'],
            ['past', 'Upcoming / closed'],
          ].map(([k, l]) => (
            <button key={k} className={tab === k ? 'btn-primary btn-sm' : 'btn-secondary btn-sm'} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>
        <div className="p-5">
          <Alert>{error}</Alert>
          {!exams && !error ? (
            <Spinner />
          ) : shown.length === 0 ? (
            <Empty>No advertisements here right now.</Empty>
          ) : (
            <div className="overflow-x-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Advt. No.</th>
                    <th>Post / Department</th>
                    <th>Posts</th>
                    <th>Qualification</th>
                    <th>Apply between</th>
                    <th>Status</th>
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {shown.map((e) => (
                    <tr key={e._id}>
                      <td className="font-mono text-xs">{e.advtNo}</td>
                      <td>
                        <div className="font-semibold">{e.title}</div>
                        <div className="text-xs text-slate-500">{e.department}</div>
                      </td>
                      <td>{e.totalPosts || '—'}</td>
                      <td>{EDU_LABELS[e.minQualification]}</td>
                      <td className="whitespace-nowrap text-xs">
                        {fmtDate(e.applyStart)} – {fmtDate(e.applyEnd)}
                      </td>
                      <td>
                        <Badge status={e.isOpen ? 'open' : 'closed'} label={e.isOpen ? 'Open' : new Date(e.applyStart) > new Date() ? 'Upcoming' : 'Closed'} />
                      </td>
                      <td>
                        <Link to={`/exams/${e._id}`} className="btn-secondary btn-sm">
                          Details{e.isOpen ? ' / Apply' : ''}
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
