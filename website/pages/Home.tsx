import { excerpts } from '../data/excerpts';
import { useLayoutEffect, useRef } from 'react';
import { SiteFooter } from '../components/SiteFooter';
import { mountPoster } from '../afisha/poster';

export function Home() {
  const root = useRef<HTMLElement>(null);
  useLayoutEffect(() => mountPoster(root.current!), []);
  return (
    <main ref={root} className="wrap index">
      <section className="billboard" aria-label="Афиша">
        <div className="paper">
          <div className="print">
            <div className="metadata">
              <time dateTime="2027-02-20">20–21 ФЕВРАЛЯ 2027</time>
              <span>19:00 — 06:30</span>
              <span>МОСКВА, СОЛЯНКА, 14А СТР. 1</span>
            </div>
            <h1 aria-label="THERE YOU ARE">
              <svg
                viewBox="0 0 934 150"
                fill="currentColor"
                fillRule="evenodd"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <path id="T" d="M0 0H76V30H55V150H21V30H0Z" />
                  <path id="H" d="M0 0H34V57H47V0H81V150H47V86H34V150H0Z" />
                  <path id="E" d="M0 0H65V29H34V58H62V86H34V121H66V150H0Z" />
                  <path
                    id="R"
                    d="M0 0H40Q80 0 80 34V51Q80 69 62 74Q80 76 80 96V135Q80 146 83 150H48Q46 147 46 135V96Q46 87 38 87H34V150H0ZM34 26V62H38Q47 62 47 53V35Q47 26 38 26Z"
                  />
                  <path id="Y" d="M0 0H35L44 57L53 0H87L60 91V150H26V91Z" />
                  <path
                    id="O"
                    d="M0 38Q0 -1 42 -1Q84 -1 84 38V112Q84 151 42 151Q0 151 0 112ZM34 34V116Q34 126 42 126Q50 126 50 116V34Q50 24 42 24Q34 24 34 34Z"
                  />
                  <path
                    id="U"
                    d="M0 0H34V115Q34 126 41.5 126Q49 126 49 115V0H83V112Q83 151 41.5 151Q0 151 0 112Z"
                  />
                  <path id="A" d="M0 150L18 0H72L90 150H55L53 124H36L34 150ZM38 98H51L45 28Z" />
                </defs>
                <g id="there">
                  <use href="#T" />
                  <use href="#H" x="80" />
                  <use href="#E" x="166" />
                  <use href="#R" x="236" />
                  <use href="#E" x="322" />
                </g>
                <g id="you">
                  <use href="#Y" x="408" />
                  <use href="#O" x="497" />
                  <use href="#U" x="586" />
                  <g transform="translate(689)">
                    <use href="#A" />
                    <use href="#R" x="93" />
                    <use href="#E" x="179" />
                  </g>
                </g>
              </svg>
            </h1>
            <div className="wall" lang="en" aria-hidden="true"></div>
            <div className="perforation">
              <span>Сорви отрывок</span>
            </div>
          </div>
          <div className="slips"></div>
        </div>
      </section>
      <section className="excerpts" id="excerpts">
        <div className="sectionline">
          <h2>Отрывки</h2>
          <button className="surprise" aria-label="Крутить барабаны и выбрать отрывок">
            <span className="reels" aria-hidden="true">
              <span className="reel">
                <span>
                  <i>7</i>
                </span>
              </span>
              <span className="reel">
                <span>
                  <i>7</i>
                </span>
              </span>
              <span className="reel">
                <span>
                  <i>7</i>
                </span>
              </span>
            </span>
            Крутить
          </button>
          <span className="announcement" role="status"></span>
        </div>
        <div className="lyrics">
          {excerpts.map((t, index) => (
            <article key={index} id={'track-' + (index + 1)} tabIndex={-1}>
              <span className="state">{t.state}</span>
              <blockquote lang="en">{t.line}</blockquote>
              <div className="credit">
                <b>{t.track}</b>
                <span>{t.artist}</span>
              </div>
            </article>
          ))}
        </div>
        <SiteFooter />
      </section>
    </main>
  );
}
