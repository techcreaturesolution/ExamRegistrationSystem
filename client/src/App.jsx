import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './components/Layout.jsx';
import { Spinner } from './components/ui.jsx';
import { useAuth } from './lib/auth.jsx';
import AdminApplicationDetail from './pages/admin/ApplicationDetail.jsx';
import AdminApplications from './pages/admin/Applications.jsx';
import AdminCandidateDetail from './pages/admin/CandidateDetail.jsx';
import AdminCandidates from './pages/admin/Candidates.jsx';
import AdminDashboard from './pages/admin/Dashboard.jsx';
import AdminExamForm from './pages/admin/ExamForm.jsx';
import AdminExams from './pages/admin/Exams.jsx';
import AdminFees from './pages/admin/Fees.jsx';
import ApplicationView from './pages/candidate/ApplicationView.jsx';
import Applications from './pages/candidate/Applications.jsx';
import Dashboard from './pages/candidate/Dashboard.jsx';
import Profile from './pages/candidate/Profile.jsx';
import { PrintPage } from './pages/candidate/Print.jsx';
import ExamDetail from './pages/ExamDetail.jsx';
import { ForgotPassword, ResetPassword } from './pages/Password.jsx';
import Home from './pages/Home.jsx';
import Login from './pages/Login.jsx';
import Register from './pages/Register.jsx';
import StatusCheck from './pages/StatusCheck.jsx';
import Verify from './pages/Verify.jsx';

function Guard({ role, children }) {
  const { user, loading } = useAuth();
  if (loading) return <Spinner />;
  if (!user) return <Navigate to="/login" replace />;
  if (role && user.role !== role) return <Navigate to={user.role === 'admin' ? '/admin' : '/dashboard'} replace />;
  return children;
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
        <Route path="/admin/fees" element={<Guard role="admin"><AdminFees /></Guard>} />
        <Route path="/admin/candidates" element={<Guard role="admin"><AdminCandidates /></Guard>} />
        <Route path="/admin/candidates/:id" element={<Guard role="admin"><AdminCandidateDetail /></Guard>} />
        <Route path="*" element={<div className="card text-center">Page not found</div>} />
      </Route>
    </Routes>
  );
}
