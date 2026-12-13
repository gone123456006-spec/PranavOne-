import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import TredsDash from './pages/TredsDash.jsx'
import TermsConditions from './pages/TermsConditions.jsx'
import RefundPolicy from './pages/RefundPolicy.jsx'
import GetAdmission from './pages/GetAdmission.jsx'
import Register from './pages/Register.jsx'
import AnalyticsRouteTracker from './components/AnalyticsRouteTracker.jsx'
import { AuthProvider } from './context/AuthContext.jsx'
import LazyJobsRoute from './pages/LazyJobsRoute.jsx'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <AnalyticsRouteTracker />
      <AuthProvider>
        <Routes>
          <Route
            path="/"
            element={<LazyJobsRoute />}
          />
          <Route path="/course" element={<App />} />
          <Route path="/institute" element={<Navigate to="/course" replace />} />
          <Route path="/register" element={<Register />} />
          <Route
            path="/jobs"
            element={<LazyJobsRoute />}
          />
          <Route path="/bucket" element={<LazyJobsRoute />} />
          <Route path="/get-admission" element={<GetAdmission />} />
          <Route path="/admission" element={<Navigate to="/get-admission" replace />} />
          <Route path="/terms" element={<TermsConditions />} />
          <Route path="/terms-and-conditions" element={<TermsConditions />} />
          <Route path="/refund-policy" element={<RefundPolicy />} />
          <Route path="/policy" element={<RefundPolicy />} />
          <Route path="/tredsdash" element={<TredsDash />} />
          <Route path="/admin" element={<Navigate to="/tredsdash" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
)
