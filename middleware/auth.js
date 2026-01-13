const { verifyGoogleToken } = require('../firebase');

/**
 * Middleware de autenticación
 * Verifica el token Bearer en el header Authorization
 */
async function authMiddleware(req, res, next) {
  const authHeader = req.headers.authorization;

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({
      error: 'No autorizado',
      message: 'Token de autenticación requerido'
    });
  }

  const token = authHeader.split('Bearer ')[1];

  try {
    const user = await verifyGoogleToken(token);
    req.user = user;
    next();
  } catch (error) {
    console.error('❌ ERROR VERIFICANDO TOKEN:', error);
    return res.status(401).json({
      error: 'Token inválido',
      message: error.message
    });
  }
}

/**
 * Middleware opcional de autenticación
 * No bloquea si no hay token, pero agrega user si existe
 */
async function optionalAuth(req, res, next) {
  const authHeader = req.headers.authorization;

  if (authHeader && authHeader.startsWith('Bearer ')) {
    const token = authHeader.split('Bearer ')[1];
    try {
      req.user = await verifyGoogleToken(token);
    } catch (error) {
      // Token inválido, continuar sin usuario
    }
  }
  next();
}

module.exports = { authMiddleware, optionalAuth };
