const { getDb } = require('../firebase');

const COLLECTION_NAME = 'vehiculos';

/**
 * Guarda múltiples vehículos en Firestore usando batch
 * @param {Array} vehicles - Array de vehículos a guardar
 * @returns {Promise<object>} - Resultado con conteo
 */
async function saveVehicles(vehicles) {
  const db = getDb();

  // No necesitamos batch global porque count lo llevamos nosotros
  let count = 0;
  const savedIds = [];

  // Firestore permite máximo 500 operaciones por batch
  const batches = [];
  let currentBatch = db.batch();
  let batchCount = 0;

  for (const vehicle of vehicles) {
    // Determinar ID único: Prioridad VIN -> Serie -> Pedido
    let docId = vehicle.vinCompleto || vehicle.serie || vehicle.pedido;

    // Fallback por seguridad si todo falla (no debería por la validación previa)
    if (!docId) {
      docId = db.collection(COLLECTION_NAME).doc().id;
    } else {
      // Sanitizar ID para evitar caracteres inválidos en rutas (ej: /)
      docId = String(docId).replace(/\//g, '_').replace(/\s+/g, '');
    }

    const docRef = db.collection(COLLECTION_NAME).doc(docId);

    // Preparar datos para upsert
    const dataToSave = {
      ...vehicle,
      updatedAt: new Date().toISOString()
    };

    // Si es un registro nuevo, createdAt lo ponemos nosotros si no viene (aunque excelService lo pone)
    // Pero si ya existe, NO queremos sobrescribir createdAt ni comentario si el nuevo está vacío

    // IMPORTANTE: Para no borrar comentarios existentes si el Excel no trae nada:
    if (!dataToSave.comentario) {
      delete dataToSave.comentario;
    }

    // Usamos merge: true para comportamiento UPSERT (actualizar si existe, crear si no)
    currentBatch.set(docRef, dataToSave, { merge: true });

    savedIds.push(docId);
    batchCount++;
    count++;

    if (batchCount >= 450) {
      batches.push(currentBatch);
      currentBatch = db.batch();
      batchCount = 0;
    }
  }

  if (batchCount > 0) {
    batches.push(currentBatch);
  }

  // Ejecutar todos los batches
  for (const b of batches) {
    await b.commit();
  }

  return {
    success: true,
    count,
    message: `${count} vehículos procesados (actualizados/creados)`,
    ids: savedIds
  };
}

/**
 * Busca vehículos por VIN de 6 dígitos
 * @param {string} vin6 - Últimos 6 dígitos del VIN
 * @returns {Promise<Array>} - Vehículos encontrados
 */
async function searchByVin6(vin6) {
  const db = getDb();
  const normalized = String(vin6).toUpperCase().trim();

  const snapshot = await db.collection(COLLECTION_NAME)
    .where('vin6', '==', normalized)
    .get();

  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
}

/**
 * Busca vehículos por coincidencia parcial en VIN
 * @param {string} query - Término de búsqueda
 * @returns {Promise<Array>} - Vehículos encontrados
 */
async function searchByPartialVin(query) {
  const db = getDb();
  const normalized = String(query).toUpperCase().trim();

  // Búsqueda por prefijo en vin6
  const snapshot = await db.collection(COLLECTION_NAME)
    .where('vin6', '>=', normalized)
    .where('vin6', '<=', normalized + '\uf8ff')
    .limit(50)
    .get();

  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
}

/**
 * Actualiza el comentario de un vehículo
 * @param {string} vehicleId - ID del documento
 * @param {string} comentario - Nuevo comentario
 * @returns {Promise<object>} - Resultado
 */
async function updateComment(vehicleId, comentario) {
  const db = getDb();
  const docRef = db.collection(COLLECTION_NAME).doc(vehicleId);

  const doc = await docRef.get();
  if (!doc.exists) {
    throw new Error('Vehículo no encontrado');
  }

  await docRef.update({
    comentario: String(comentario || '').trim(),
    updatedAt: new Date().toISOString()
  });

  return {
    success: true,
    id: vehicleId,
    message: 'Comentario actualizado correctamente'
  };
}

/**
 * Obtiene todos los vehículos
 * @param {number} limit - Límite de resultados
 * @returns {Promise<Array>} - Todos los vehículos
 */
async function getAllVehicles(limit = 10000) {
  const db = getDb();

  const snapshot = await db.collection(COLLECTION_NAME)
    .orderBy('createdAt', 'desc')
    .limit(limit)
    .get();

  return snapshot.docs.map(doc => ({
    id: doc.id,
    ...doc.data()
  }));
}

/**
 * Obtiene un vehículo por ID
 * @param {string} vehicleId - ID del documento
 * @returns {Promise<object|null>} - Vehículo o null
 */
async function getVehicleById(vehicleId) {
  const db = getDb();
  const doc = await db.collection(COLLECTION_NAME).doc(vehicleId).get();

  if (!doc.exists) return null;

  return {
    id: doc.id,
    ...doc.data()
  };
}

/**
 * Elimina todos los vehículos (útil para reimportar)
 * @returns {Promise<object>} - Resultado
 */
async function deleteAllVehicles() {
  const db = getDb();
  const snapshot = await db.collection(COLLECTION_NAME).get();

  const batches = [];
  let currentBatch = db.batch();
  let batchCount = 0;
  let totalDeleted = 0;

  for (const doc of snapshot.docs) {
    currentBatch.delete(doc.ref);
    batchCount++;
    totalDeleted++;

    if (batchCount >= 450) {
      batches.push(currentBatch);
      currentBatch = db.batch();
      batchCount = 0;
    }
  }

  if (batchCount > 0) {
    batches.push(currentBatch);
  }

  for (const b of batches) {
    await b.commit();
  }

  return {
    success: true,
    deleted: totalDeleted,
    message: `${totalDeleted} vehículos eliminados`
  };
}

/**
 * Obtiene estadísticas de la colección
 * @returns {Promise<object>} - Estadísticas
 */
async function getStats() {
  const db = getDb();
  const snapshot = await db.collection(COLLECTION_NAME).count().get();

  return {
    total: snapshot.data().count,
    collection: COLLECTION_NAME
  };
}

module.exports = {
  saveVehicles,
  searchByVin6,
  searchByPartialVin,
  updateComment,
  getAllVehicles,
  getVehicleById,
  deleteAllVehicles,
  getStats
};
