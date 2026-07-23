import Header from "./Header";
import Footer from "./Footer";
import AdminMenu from "./AdminMenu";
import { useAuth } from "../../context/AuthContext";
import "./Layout.css";

const Layout = ({ children }) => {
  const { user } = useAuth();

  return (
    <div className={`layout ${user?.esAdmin ? "layout--admin" : ""}`}>
      <Header />

      {user?.esAdmin && <AdminMenu />}

      <main className="layout__content">
        {children}
      </main>

      <Footer />
    </div>
  );
};

export default Layout;