import { HashRouter, Navigate, Route, Routes } from 'react-router-dom';
import { HubPage } from './hub/HubPage';
import { GamePlayerPage } from './shell/GamePlayerPage';

export function App() {
  return (
    <HashRouter>
      <Routes>
        <Route path="/" element={<HubPage />} />
        <Route path="/play/:gameId" element={<GamePlayerPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </HashRouter>
  );
}

export default App;
