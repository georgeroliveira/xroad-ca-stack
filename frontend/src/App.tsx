import { Routes, Route, Navigate } from 'react-router-dom';
import Login from '@/pages/Login';
import Setup from '@/pages/Setup';
import Dashboard from '@/pages/Dashboard';
import Certificates from '@/pages/Certificates';
import SignCertificate from '@/pages/SignCertificate';
import CertificateDetail from '@/pages/CertificateDetail';
import AuditLog from '@/pages/AuditLog';
import XRoadGuide from '@/pages/XRoadGuide';
import Downloads from '@/pages/Downloads';
import Layout from '@/components/Layout';
import ProtectedRoute from '@/components/ProtectedRoute';

export default function App() {
  return (
    <Routes>
      <Route path="/setup" element={<Setup />} />
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute><Layout /></ProtectedRoute>}>
        <Route path="/"                       element={<Dashboard />} />
        <Route path="/certificates"           element={<Certificates />} />
        <Route path="/certificates/:serial"   element={<CertificateDetail />} />
        <Route path="/sign"                   element={<SignCertificate />} />
        <Route path="/xroad"                  element={<XRoadGuide />} />
        <Route path="/audit"                  element={<AuditLog />} />
        <Route path="/downloads"              element={<Downloads />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
