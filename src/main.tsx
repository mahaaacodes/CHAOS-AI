import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import './styles.css'
import './providers.css'
import './chat.css'
import './markdown.css'
import './usage.css'

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
)
