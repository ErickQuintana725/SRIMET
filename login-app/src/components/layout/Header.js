import logoUASLP from "../../assets/images/LogoUASLP.png";
import logoIMET from "../../assets/images/LogoIMET.png";
import "./Header.css";

const Header = () => {
  return (
    <header className="header">
      <div className="header__logos">
        <img src={logoUASLP} alt="UASLP" className="header__logo header__logo--uaslp" />
        <div className="header__divider" />
        <img src={logoIMET} alt="Instituto de Metalurgia" className="header__logo header__logo--imet" />
      </div>
      <div className="header__title">
        <span className="header__title-code">SRIMET</span>
        <span className="header__title-desc">Sistema de Reservación de<br />espacios del Instituto de Metalurgia</span>
      </div>
    </header>
  );
};

export default Header;
