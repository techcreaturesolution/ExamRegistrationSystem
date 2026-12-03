import { Link, NavLink, Outlet, useNavigate } from 'react-router-dom';
import { useAuth } from '../lib/auth';
import { STAFF_ROLE_LABELS } from '../lib/types';
import { useMeta } from '../lib/meta';
import { useFontSize, useLang } from '../lib/i18n';

const navCls = ({ isActive }: { isActive: boolean }) => `rounded-md px-3 py-1.5 text-sm font-medium ${isActive ? 'bg-white/20 text-white' : 'text-blue-100 hover:bg-white/10 hover:text-white'}`;

export default function Layout() {
  const { user, logout } = useAuth();
  const meta = useMeta();
  const nav = useNavigate();
  const { lang, setLang, t } = useLang();
  const font = useFontSize();
  const links = !user
    ? [
        ['/', 'Advertisements'],
        ['/status', 'Application Status'],
        ['/results', 'Results'],
        ['/recover', 'Find my number'],
        ['/register', 'New Registration'],
        ['/login', 'Login'],
      ]
    : user.role === 'admin'
      ? ([
          ['/admin', 'Dashboard'],
          ['/admin/exams', 'Advertisements'],
          ['/admin/applications', 'Applications'],
          ['/admin/candidates', 'Candidates'],
          ['/admin/centres', 'Centres'],
          ['/admin/fees', 'Fees', 'fees'],
          ['/admin/staff', 'Staff', 'staff'],
          ['/admin/audit', 'Audit log', 'audit'],
        ].filter(([, , perm]) => !perm || user.permissions?.includes(perm as never)) as string[][])
      : [
          ['/dashboard', 'Dashboard'],
          ['/profile', 'My Profile'],
          ['/', 'Advertisements'],
          ['/applications', 'My Applications'],
          ['/results', 'Results'],
        ];
  return (
    <div className="flex min-h-screen flex-col">
      <header className="no-print bg-brand-900 text-white">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center gap-4 px-4 py-3">
          <Link to="/" className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white font-bold text-brand-900">ER</div>
            <div>
              <div className="text-base font-bold leading-tight">{meta?.orgName || 'Examination Board'}</div>
              <div className="text-xs text-blue-200">{t('Online Candidate Registration System')}</div>
            </div>
          </Link>
          <nav className="ml-auto flex flex-wrap items-center gap-1">
            {links.map(([to, label]) => (
              <NavLink key={to + label} to={to} end className={navCls}>
                {user?.role === 'admin' ? label : t(label)}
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
                {t('Logout')}
              </button>
            )}
          </nav>
          <div className="flex items-center gap-1 text-xs" role="group" aria-label={t('Text size')}>
            <button type="button" className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 disabled:opacity-40" onClick={font.smaller} disabled={font.step === 0} aria-label="Decrease text size" title="Decrease text size">
              A-
            </button>
            <button type="button" className="rounded bg-white/10 px-2 py-1 hover:bg-white/20" onClick={font.reset} aria-label="Default text size" title="Default text size">
              A
            </button>
            <button type="button" className="rounded bg-white/10 px-2 py-1 hover:bg-white/20 disabled:opacity-40" onClick={font.larger} disabled={font.step === font.max} aria-label="Increase text size" title="Increase text size">
              A+
            </button>
            <button type="button" className="ml-1 rounded bg-white px-2 py-1 font-semibold text-brand-900" onClick={() => setLang(lang === 'en' ? 'gu' : 'en')} aria-label={lang === 'en' ? 'ગુજરાતીમાં જુઓ' : 'View in English'}>
              {lang === 'en' ? 'ગુજરાતી' : 'English'}
            </button>
          </div>
        </div>
        {user && (
          <div className="bg-brand-700/60 text-xs text-blue-100">
            <div className="mx-auto max-w-7xl px-4 py-1">
              {t('Signed in as')} <b className="text-white">{user.name}</b>
              {user.registrationNo && (
                <>
                  {' '}· {t('OTR No.')} <b className="text-white">{user.registrationNo}</b>
                </>
              )}
              {user.role === 'admin' && ` · ${STAFF_ROLE_LABELS[user.staffRole || 'super']}`}
            </div>
          </div>
        )}
      </header>
      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-6 print:p-0">
        <Outlet />
      </main>
      <footer className="no-print border-t border-slate-200 bg-white py-4 text-center text-xs text-slate-500">{t('Read the advertisement carefully before applying. Keep your OTR number, application number and confirmation number safe.')}</footer>
    </div>
  );
}
