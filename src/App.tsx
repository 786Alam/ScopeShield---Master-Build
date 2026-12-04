import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppProvider } from './context/AppContext';
import { Layout } from './components/Layout';
import { CommandCenter } from './pages/CommandCenter';
import { ProjectsScopeGuard } from './pages/ProjectsScopeGuard';
import { CreepDetector } from './pages/CreepDetector';
import { ChangeOrders } from './pages/ChangeOrders';
import { AuditVault } from './pages/AuditVault';
import { ClientPortal } from './pages/ClientPortal';
import { GovernanceSettings } from './pages/GovernanceSettings';

export default function App() {
  return (
    <AppProvider>
      <HashRouter>
        <Layout>
          <Routes>
            <Route path="/" element={<CommandCenter />} />
            <Route path="/projects" element={<ProjectsScopeGuard />} />
            <Route path="/creep-detector" element={<CreepDetector />} />
            <Route path="/change-orders" element={<ChangeOrders />} />
            <Route path="/audit-vault" element={<AuditVault />} />
            <Route path="/portal/:token" element={<ClientPortal />} />
            <Route path="/settings" element={<GovernanceSettings />} />
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Layout>
      </HashRouter>
    </AppProvider>
  );
}
