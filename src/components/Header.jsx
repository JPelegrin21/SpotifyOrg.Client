import logoUrl from '/favicon.svg';


export default function Header() {
    return (
        <header className="header container">
            <div className="brand">
                <img className="logo" src={logoUrl} alt="Logo" />
                <div>
                    <div className="title">Spotify Playlists</div>
                    <div className="subtitle">Cliente • Gestión de playlists</div>
                </div>
            </div>
            <nav>
                <a className="btn secondary" href="https://developer.spotify.com/documentation/web-api" target="_blank" rel="noreferrer">
                    Docs API Spotify
                </a>
            </nav>
        </header>
    );
}