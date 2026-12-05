import facadeDesktop from './assets/facade-front-desktop.webp';
import facadeMobile from './assets/facade-front-mobile.webp';

export function FacadePicture({ className = '' }: { className?: string }) {
  return (
    <picture className={className}>
      <source media="(max-width: 700px)" srcSet={facadeMobile} />
      <img src={facadeDesktop} alt="Ночной лицей с центральным входом и пятью этажами." fetchPriority="high" />
    </picture>
  );
}
