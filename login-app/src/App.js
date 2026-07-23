import { Routes, Route } from "react-router-dom";
import Home from "./pages/Home";
import Login from "./pages/Login";
import Reservar from "./pages/Reservar";
import ReservarDetalle from "./pages/ReservarDetalle";
import ReservacionConfirmada from "./pages/ReservacionConfirmada";
import Cancelar from "./pages/Cancelar";
import ProtectedRoute from "./components/ProtectedRoute";
import AdminRoute from "./components/AdminRoute";
import AgendaSemana from "./pages/AgendaSemana";
import GestionarEspacios from "./pages/GestionarEspacios";
import EditarHorarioFijo from "./pages/EditarHorarioFijo";
import HistorialReservaciones from "./pages/HistorialReservaciones";
import Administradores from "./pages/Administradores";
import CalendarioAcademico from "./pages/CalendarioAcademico";
import { AuthProvider } from "./context/AuthContext";

const App = () => {
  return (
    <AuthProvider>
      <Routes>
        <Route path="/login" element={<Login />} />

        <Route element={<ProtectedRoute />}>
          <Route path="/home" element={<Home />} />
          <Route path="/reservar" element={<Reservar />} />
          <Route path="/reservar/:id" element={<ReservarDetalle />} />
          <Route path="/reservacion-confirmada" element={<ReservacionConfirmada />} />
          <Route path="/cancelar" element={<Cancelar />} />

          <Route element={<AdminRoute />}>
            <Route path="/admin" element={<Home />} />
            <Route path="/admin/agenda-semana" element={<AgendaSemana />} />
            <Route path="/admin/gestionar-espacios" element={<GestionarEspacios />} />
            <Route path="/admin/gestionar-espacios/:id/horario" element={<EditarHorarioFijo />} />
            <Route path="/admin/historial-reservaciones" element={<HistorialReservaciones />} />
            <Route path="/admin/administradores" element={<Administradores />} />
            <Route path="/admin/calendario-academico" element={<CalendarioAcademico />}
/>
          </Route>
        </Route>

        <Route path="*" element={<Login />} />
      </Routes>
    </AuthProvider>
  );
};

export default App;