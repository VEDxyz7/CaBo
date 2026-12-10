import { SiteFooter } from "@/components/layout/site-footer";
import { SiteHeader } from "@/components/layout/site-header";

export default function Home() {
  return (
    <div id="top" className="page-shell">
      <a className="skip-link" href="#main-content">Skip to content</a>
      <SiteHeader />

      <main id="main-content">
        <section className="hero grid items-center gap-12 lg:grid-cols-[1.05fr_1fr]" aria-labelledby="hero-heading">
          <div className="hero-copy">
            <p className="eyebrow flex items-center gap-3">
              <span className="status-dot" aria-hidden="true" />
              A confidential card game
            </p>
            <h1 id="hero-heading">Keep your<br />cards <em>close.</em></h1>
            <p className="hero-description">
              A multiplayer game of memory, timing, and a little misdirection.
              Remember what you see. Make your move. Finish with the lowest score.
            </p>
            <div className="hero-actions flex flex-wrap items-center gap-5 sm:gap-7">
              <button className="play-button" type="button" disabled aria-describedby="availability-note">
                Play CABO <span aria-hidden="true">↗</span>
              </button>
              <a className="text-link" href="#the-game">Discover the game <span aria-hidden="true">↓</span></a>
            </div>
            <p id="availability-note" className="availability-note">Coming soon. Gameplay is not available in this preview.</p>
          </div>

          <div className="table-preview" aria-hidden="true">
            <span className="table-orbit table-orbit-outer" />
            <span className="table-orbit table-orbit-inner" />
            <div className="preview-caption"><span className="small-diamond">◇</span> THE UNKNOWN IS PART OF THE GAME</div>
            <div className="card-grid">
              <div className="card-back"><span className="card-corner">C</span><span className="card-seal">◇</span><span className="card-corner card-corner-bottom">C</span></div>
              <div className="card-back card-back-gold"><span className="card-corner">C</span><span className="card-seal">◇</span><span className="card-corner card-corner-bottom">C</span></div>
              <div className="card-back"><span className="card-corner">C</span><span className="card-seal">◇</span><span className="card-corner card-corner-bottom">C</span></div>
              <div className="card-back"><span className="card-corner">C</span><span className="card-seal">◇</span><span className="card-corner card-corner-bottom">C</span></div>
            </div>
            <div className="table-tag"><span className="lock-icon">▣</span> Face down. Possibilities open.</div>
            <span className="preview-label">VISUAL PREVIEW / NO LIVE GAME</span>
          </div>
        </section>

        <section id="the-game" className="game-overview" aria-labelledby="overview-heading">
          <div className="section-heading flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="eyebrow">SIMPLE TO LEARN. PLENTY TO REMEMBER.</p>
              <h2 id="overview-heading">Less in your hand. More on your mind.</h2>
            </div>
            <span className="section-marker" aria-hidden="true">01 — THE GAME</span>
          </div>
          <div className="overview-grid grid gap-8 md:grid-cols-3">
            <article>
              <p className="feature-number" aria-hidden="true">01 <span>◇</span></p>
              <h3>Remember.</h3>
              <p>Start with four face-down cards. Peek at your bottom two, then keep what you learn in mind.</p>
            </article>
            <article>
              <p className="feature-number" aria-hidden="true">02 <span>↔</span></p>
              <h3>Make your move.</h3>
              <p>Draw, replace, or discard. Optional powers let you peek and swap; matching ranks open the door to a snap.</p>
            </article>
            <article>
              <p className="feature-number" aria-hidden="true">03 <span>↘</span></p>
              <h3>Know when to call.</h3>
              <p>Call CABO to start the final round. When the last snap window closes, the lowest total wins.</p>
            </article>
          </div>
        </section>

        <section id="project-status" className="project-status grid gap-7 md:grid-cols-[1fr_1.15fr]" aria-labelledby="status-heading">
          <div>
            <p className="eyebrow">THE NEXT CHAPTER</p>
            <h2 id="status-heading">Private by design.<br /><span>Still in the making.</span></h2>
          </div>
          <div className="status-copy">
            <p>CABO is being developed for confidential gameplay with Zama FHE, targeting Ethereum Sepolia. Hidden cards and selective peeks are planned features.</p>
            <p>This temporary landing page is the frontend foundation. Multiplayer, encryption, wallets, and on-chain gameplay are not connected yet.</p>
            <p className="scope-note">Free-to-play MVP <span aria-hidden="true">·</span> No entry fees or stakes</p>
          </div>
        </section>
      </main>

      <SiteFooter />
    </div>
  );
}
