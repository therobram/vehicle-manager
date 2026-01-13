const admin = require('firebase-admin');
const { OAuth2Client } = require('google-auth-library');

let db = null;
let authClient = null;

/**
 * Inicializa Firebase Admin SDK
 * Soporta: credenciales por archivo JSON o variables de entorno (Cloud Run)
 */
function initializeFirebase() {
  if (db) return db;

  try {
    // Opción 1: Variable de entorno con JSON completo (Cloud Run)
    if (process.env.FIREBASE_CONFIG) {
      const serviceAccount = JSON.parse(process.env.FIREBASE_CONFIG);
      admin.initializeApp({
        credential: admin.credential.cert(serviceAccount)
      });
    }
    // Opción 2: Archivo de credenciales local
    else if (process.env.GOOGLE_APPLICATION_CREDENTIALS) {
      admin.initializeApp({
        credential: admin.credential.applicationDefault()
      });
    }
    // Opción 3: Default (para desarrollo local con gcloud auth)
    else {
      admin.initializeApp();
    }

    db = admin.firestore();

    // Inicializar cliente de Google Auth si tenemos Client ID
    if (process.env.GOOGLE_CLIENT_ID) {
      authClient = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);
    }

    console.log('✅ Firebase inicializado correctamente');
    return db;
  } catch (error) {
    console.error('❌ Error inicializando Firebase:', error.message);
    throw error;
  }
}

/**
 * Verifica token de ID de Google
 * @param {string} idToken - Token JWT de Google Sign-In
 * @returns {Promise<object>} - Datos del usuario decodificados
 */
async function verifyGoogleToken(idToken) {
  try {
    console.log('🔍 Verificando token con Google Auth Library...');
    if (!authClient) {
      console.error('⚠️ authClient es null. GOOGLE_CLIENT_ID:', process.env.GOOGLE_CLIENT_ID);
      throw new Error('GOOGLE_CLIENT_ID no configurado en servidor');
    }

    console.log('ℹ️ Usando Client ID:', process.env.GOOGLE_CLIENT_ID);

    const ticket = await authClient.verifyIdToken({
      idToken: idToken,
      audience: process.env.GOOGLE_CLIENT_ID
    });

    const payload = ticket.getPayload();
    console.log('✅ Token verificado. Usuario:', payload.email);

    return {
      uid: payload.sub,
      email: payload.email,
      name: payload.name,
      picture: payload.picture
    };
  } catch (error) {
    console.error('❌ Error detallado en verifyGoogleToken:', error);
    // Fallback: Si falla la librería de Google, intentar (por si acaso) con Admin SDK pero sabiendo que fallará por audiencia
    // Pero el error indica que YA se está ejecutando Admin SDK. Esto es muy extraño si el código es el de arriba.
    throw new Error(`Fallo de verificación: ${error.message}`);
  }
}

module.exports = {
  initializeFirebase,
  verifyGoogleToken,
  getDb: () => db
};
