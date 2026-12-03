import type { User } from './lib/types';
import type { ReactNode } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout';
import { Spinner } from './components/ui';
import { useAuth } from './lib/auth';
import AdminApplicationDetail from './pages/admin/ApplicationDetail';
import AdminApplications from './pages/admin/Applications';
import AdminCandidateDetail from './pages/admin/CandidateDetail';
import AdminCandidates from './pages/admin/Candidates';
import AdminDashboard from './pages/admin/Dashboard';
import AdminExamForm from './pages/admin/ExamForm';
import AdminExams from './pages/admin/Exams';
import AdminFees from './pages/admin/Fees';
import AdminCentres from './pages/admin/Centres';
import AdminSeating from './pages/admin/Seating';
import AdminResults from './pages/admin/Results';
import Results from './pages/Results';
import AdminStaff from './pages/admin/Staff';
import AdminAudit from './pages/admin/Audit';
import ApplicationView from './pages/candidate/ApplicationView';
import Applications from './pages/candidate/Applications';
import Dashboard from './pages/candidate/Dashboard';
import Profile from './pages/candidate/Profile';
import { PrintPage } from './pages/candidate/Print';
import ExamDetail from './pages/ExamDetail';
import { ForgotPassword, ResetPassword } from './pages/Password';
import Home from './pages/Home';
import Login from './pages/Login';
import Register from './pages/Register';
import Recover from './pages/Recover';
import StatusCheck from './pages/StatusCheck';
import Verify from './pages/Verify';

function Guard({ role, children }: { role?: User['role']; children: ReactNode }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return <>{children}</>;
}

export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/exams/:id" element={<ExamDetail />} />
        <Route path="/login" element={<Login />} />
        <Route path="/register" element={<Register />} />
        <Route path="/forgot-password" element={<ForgotPassword />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/status" element={<StatusCheck />} />
        <Route path="/results" element={<Results />} />
        <Route path="/recover" element={<Recover />} />
        <Route path="/verify/:code?" element={<Verify />} />

        <Route path="/dashboard" element={<Guard role="candidate"><Dashboard /></Guard>} />
        <Route path="/profile" element={<Guard role="candidate"><Profile /></Guard>} />
        <Route path="/applications" element={<Guard role="candidate"><Applications /></Guard>} />
        <Route path="/applications/:id" element={<Guard role="candidate"><ApplicationView /></Guard>} />
        <Route path="/print/:type/:id" element={<Guard><PrintPage /></Guard>} />

        <Route path="/admin" element={<Guard role="admin"><AdminDashboard /></Guard>} />
        <Route path="/admin/exams" element={<Guard role="admin"><AdminExams /></Guard>} />
        <Route path="/admin/exams/new" element={<Guard role="admin"><AdminExamForm /></Guard>} />
        <Route path="/admin/exams/:id" element={<Guard role="admin"><AdminExamForm /></Guard>} />
        <Route path="/admin/applications" element={<Guard role="admin"><AdminApplications /></Guard>} />
        <Route path="/admin/applications/:id" element={<Guard role="admin"><AdminApplicationDetail /></Guard>} />
        <Route path="/admin/centres" element={<Guard role="admin"><AdminCentres /></Guard>} />
        <Route path="/admin/exams/:id/seating" element={<Guard role="admin"><AdminSeating /></Guard>} />
        <Route path="/admin/exams/:id/results" element={<Guard role="admin"><AdminResults /></Guard>} />
        <Route path="/admin/fees" element={<Guard role="admin"><AdminFees /></Guard>} />
        <Route path="/admin/staff" element={<Guard role="admin"><AdminStaff /></Guard>} />
        <Route path="/admin/audit" element={<Guard role="admin"><AdminAudit /></Guard>} />
        <Route path="/admin/candidates" element={<Guard role="admin"><AdminCandidates /></Guard>} />
        <Route path="/admin/candidates/:id" element={<Guard role="admin"><AdminCandidateDetail /></Guard>} />
        <Route path="*" element={<div className="card text-center">Page not found</div>} />
      </Route>
    </Routes>
  );
}
