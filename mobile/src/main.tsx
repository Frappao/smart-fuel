import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'

import { ResultsMapProvider } from '../../components/map/ResultsMapContext'
import '../../components/map/price-map.css'
import MobileCalculator from './MobileCalculator'
import './styles.css'

const rootElement = document.getElementById('root')

if (!rootElement) {
  throw new Error('Missing mobile application root element.')
}

createRoot(rootElement).render(
  <StrictMode>
    <ResultsMapProvider>
      <MobileCalculator />
    </ResultsMapProvider>
  </StrictMode>,
)
