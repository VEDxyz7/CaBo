export function SiteHeader() {
  return (
    <header className="site-header flex items-center justify-between gap-6">
      <a className="brand inline-flex items-center gap-3" href="#top" aria-label="CABO home">
        <span className="brand-mark" aria-hidden="true">◇</span>
        <span>CABO<span className="brand-period">.</span></span>
      </a>
      <nav className="flex items-center gap-6 sm:gap-9" aria-label="Main navigation">
        <a className="nav-link" href="#the-game">The game</a>
        <a className="nav-link" href="#project-status">Project status <span aria-hidden="true">↗</span></a>
      </nav>
    </header>
  );
}
