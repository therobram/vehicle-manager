import { createContext, useContext, useState, useEffect } from 'react';
import { GoogleOAuthProvider } from '@react-oauth/google';
import { jwtDecode } from 'jwt-decode';

const AuthContext = createContext();

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [token, setToken] = useState(null);
  const [loading, setLoading] = useState(true);
  const [clientId, setClientId] = useState(null);

  useEffect(() => {
    // Fetch Client ID from backend
    fetch('/api/config')
      .then(res => res.json())
      .then(data => setClientId(data.googleClientId))
      .catch(err => console.error("Error loading config:", err));

    // Restore session
    const savedToken = localStorage.getItem('authToken');
    if (savedToken) {
      try {
        const decoded = jwtDecode(savedToken);
        // Check expiration (exp is in seconds, Date.now() in ms)
        if (decoded.exp * 1000 < Date.now()) {
          console.warn('Sesión expirada');
          localStorage.removeItem('authToken');
        } else {
          setUser(decoded);
          setToken(savedToken);
        }
      } catch (e) {
        console.error('Error decodificando token guardado:', e);
        localStorage.removeItem('authToken');
      }
    }
    setLoading(false);
  }, []);

  const login = (credentialResponse) => {
    const credential = credentialResponse.credential;
    const decoded = jwtDecode(credential);
    setUser(decoded);
    setToken(credential);
    localStorage.setItem('authToken', credential);
  };

  const logout = () => {
    setUser(null);
    setToken(null);
    localStorage.removeItem('authToken');
  };

  if (!clientId) return <div className="min-h-screen bg-background flex items-center justify-center text-primary">Cargando configuración...</div>;

  return (
    <GoogleOAuthProvider clientId={clientId}>
      <AuthContext.Provider value={{ user, token, login, logout, loading }}>
        {children}
      </AuthContext.Provider>
    </GoogleOAuthProvider>
  );
}

export const useAuth = () => useContext(AuthContext);
