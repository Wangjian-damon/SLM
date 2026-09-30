import { NavLink, Navigate, Route, Routes } from 'react-router-dom'
import { ComparePage } from './pages/ComparePage'
import { DatasetsPage } from './pages/DatasetsPage'
import { ExperimentDetailPage } from './pages/ExperimentDetailPage'
import { ExperimentsPage } from './pages/ExperimentsPage'
import { ModelsPage } from './pages/ModelsPage'
import { RouterPage } from './pages/RouterPage'
import { TraceDetailPage } from './pages/TraceDetailPage'

function App() {
  const navClass = ({ isActive }: { isActive: boolean }) =>
    isActive ? 'nav-link active' : 'nav-link'

  return (
    <div className="app">
      <header className="topbar">
        <span className="brand">SLM Lab</span>
        <nav className="nav">
          <NavLink to="/router" className={navClass}>
            Router
          </NavLink>
          <NavLink to="/models" className={navClass}>
            Models
          </NavLink>
          <NavLink to="/datasets" className={navClass}>
            Datasets
          </NavLink>
          <NavLink to="/experiments" className={navClass}>
            Experiments
          </NavLink>
          <NavLink to="/compare" className={navClass}>
            Compare
          </NavLink>
        </nav>
      </header>
      <main className="content">
        <Routes>
          <Route path="/" element={<Navigate to="/models" replace />} />
          <Route path="/router" element={<RouterPage />} />
          <Route path="/models" element={<ModelsPage />} />
          <Route path="/datasets" element={<DatasetsPage />} />
          <Route path="/experiments" element={<ExperimentsPage />} />
          <Route path="/experiments/:experimentId" element={<ExperimentDetailPage />} />
          <Route path="/compare" element={<ComparePage />} />
          <Route path="/traces/:traceId" element={<TraceDetailPage />} />
        </Routes>
      </main>
    </div>
  )
}

export default App
