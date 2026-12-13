import { lazy, Suspense } from 'react';
import { Routes, Route, Navigate, Outlet } from 'react-router-dom';
import Layout, { Bare } from './components/Layout';
import { RequireAuth } from './auth';

// Pages chargées à la demande : le premier chargement reste léger quand l'app grossit.
const League = lazy(() => import('./pages/League'));
const Player = lazy(() => import('./pages/Player'));
const Calendar = lazy(() => import('./pages/Calendar'));
const Birthdays = lazy(() => import('./pages/Birthdays'));
const Favorite = lazy(() => import('./pages/Favorite'));
const Live = lazy(() => import('./pages/Live'));
const Welcome = lazy(() => import('./pages/Welcome'));
const Login = lazy(() => import('./pages/Login'));
const Invite = lazy(() => import('./pages/Invite'));
const VerifyEmail = lazy(() => import('./pages/VerifyEmail'));
const AuthAction = lazy(() => import('./pages/AuthAction'));
const ChoosePseudo = lazy(() => import('./pages/ChoosePseudo'));

const Page = () => <Suspense fallback={<p className="state">Chargement…</p>}><Outlet /></Suspense>;

// Tout le site demande un compte, sauf /login. Après l'inscription : /welcome (championnat, équipe, joueur).
export default function App() {
  return (
    <Routes>
      <Route element={<Bare><Page /></Bare>}>
        <Route path="/login" element={<Login />} />
        <Route path="/verify-email" element={<VerifyEmail />} />
        <Route path="/auth/action" element={<AuthAction />} />
        <Route path="/pseudo" element={<ChoosePseudo />} />
        <Route path="/welcome" element={<RequireAuth onboarding><Welcome /></RequireAuth>} />
      </Route>
      <Route element={<RequireAuth><Layout><Page /></Layout></RequireAuth>}>
        <Route path="/" element={<Navigate to="/favorite" replace />} />
        <Route path="/favorite" element={<Favorite />} />
        <Route path="/live" element={<Live />} />
        <Route path="/league/:id" element={<League />} />
        <Route path="/player/:id" element={<Player />} />
        <Route path="/calendar" element={<Calendar />} />
        <Route path="/birthdays" element={<Birthdays />} />
        <Route path="/invite" element={<Invite />} />
        <Route path="*" element={<p className="state">Page introuvable.</p>} />
      </Route>
    </Routes>
  );
}
