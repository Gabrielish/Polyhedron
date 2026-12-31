import { HashRouter, Navigate, Route, Routes } from 'react-router-dom'
import { Toaster } from 'sonner'
import { MainLayout } from './components/layout/MainLayout'
import { TranslationSessionProvider } from './context/TranslationSession'
import { ThemeProvider } from './context/ThemeContext'
import { DialogueNodesPage } from './pages/DialogueNodesPage'
import { ConsistencyPage } from './pages/ConsistencyPage'
import { ReferencePage } from './pages/ReferencePage'
import { TranslatePage } from './pages/TranslatePage'
import { SpellsPage } from './pages/SpellsPage'

function App(): React.JSX.Element {
  return (
    <HashRouter>
      <Toaster position="bottom-right" theme="dark" />
      <Routes>
        <Route
          element={
            <ThemeProvider>
              <TranslationSessionProvider>
                <MainLayout />
              </TranslationSessionProvider>
            </ThemeProvider>
          }
        >
          <Route index element={<Navigate to="/translate" replace />} />
          <Route path="/translate" element={<TranslatePage />} />
          <Route path="/consistency" element={<ConsistencyPage />} />
          <Route path="/dialogues" element={<DialogueNodesPage />} />
          <Route path="/game-data" element={<ReferencePage />} />
          <Route path="/spells" element={<SpellsPage />} />
          <Route path="*" element={<Navigate to="/translate" replace />} />
        </Route>
      </Routes>
    </HashRouter>
  )
}

export default App
