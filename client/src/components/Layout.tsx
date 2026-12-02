import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { useMeta } from '../lib/meta';

const navCls = ({ isActive }: { isActive: boolean }) => `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white/20 text-white' : 'text-blue-100 hover:bg-white/10 hover:text-white'}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const meta = useMeta();
  const nav = useNavigate();
  const links = !user
    ? [
        ['/', 'Advertisements'],
        ['/status', 'Application Status'],
        ['/register', 'New Registration'],
        ['/login', 'Login'],
      ]
    : user.role === 'admin'
      ? [
          ['/admin', 'Dashboard'],
          ['/admin/exams', 'Advertisements'],
          ['/admin/applications', 'Applications'],
          ['/admin/candidates', 'Candidates'],
          ['/admin/fees', 'Fees'],
        ]
      : [
          ['/dashboard', 'Dashboard'],
          ['/profile', 'My Profile'],
          ['/', 'Advertisements'],
          ['/applications', 'My Applications'],
        ];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print bg-brand-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white font-bold text-brand-900">ER</div>
            <div>
              <div className="text-base font-bold leading-tight">{meta?.orgName || 'Examination Board'}</div>
              <div className="text-xs text-blue-200">Online Candidate Registration System</div>
            </div>
          </Link>
          <nav className="ml-auto flex flex-wrap items-center gap-1">
            {links.map(([to, label]) => (
              <NavLink key={to + label} to={to} end className={navCls}>
                {label}
              </NavLink>
            ))}
            {user && (
              <button
                className="ml-2 rounded-md bg-white/10 px-3 py-1.5 text-sm hover:bg-white/20"
                onClick={() => {
                  logout();
                  nav('/login');
                }}
              >
                Logout
              </button>
            )}
          </nav>
        </div>
        {user && (
          <div className="bg-brand-700/60 text-xs text-blue-100">
            <div className="mx-auto max-w-7xl px-4 py-1">
              Signed in as <b className="text-white">{user.name}</b>
              {user.registrationNo && (
                <>
                  {' '}· OTR No. <b className="text-white">{user.registrationNo}</b>
                </>
              )}
              {user.role === 'admin' && ' · Administrator'}
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 print:p-0">
        <Outlet />
      </main>
      <footer className="no-print border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">Read the advertisement carefully before applying. Keep your OTR number, application number and confirmation number safe.</footer>
    </div>
  );
}
