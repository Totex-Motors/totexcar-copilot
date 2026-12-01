import { createRoot } from 'react-dom/client'
import App from './App.tsx'
import './lapidacao/tokens.css'
import './index.css'
import './lapidacao/direcao.css'
import './lapidacao/cena-3d.css'
import './lapidacao/lugares-3d.css'
import './lapidacao/degraus-3d.css'
import './lapidacao/ajustes.css'
import './lapidacao/ajustes-cliente.css'

createRoot(document.getElementById("root")!).render(<App />);
