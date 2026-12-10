
import { useEffect } from 'react'
import api from '../services/api'

function CsrfInitializer() {
  useEffect(() => {
    const initializeCsrf = async () => {
      try {
        await api.get('auth/csrf/')
      } catch (error) {
        console.error('CSRF initialization failed:', error)
      }
    }
    initializeCsrf()
  }, [])

  return null
}

export default CsrfInitializer
