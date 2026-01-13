require('dotenv').config();

const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const multer = require('multer');
const path = require('path');
const { body, query, param, validationResult } = require('express-validator');

const { initializeFirebase } = require('./firebase');
const { authMiddleware, optionalAuth } = require('./middleware/auth');
const { processExcelBuffer, generateExcelBuffer } = require('./services/excelService');
const vehicleService = require('./services/vehicleService');

const app = express();
const PORT = process.env.PORT || 8080;

// ============================================
// SEGURIDAD Y MIDDLEWARES
// ============================================

// Helmet con CSP ajustado para Google Sign-In
/*
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", "'unsafe-inline'", "https://accounts.google.com", "https://apis.google.com"],
      styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com", "https://accounts.google.com"],
      fontSrc: ["'self'", "https://fonts.gstatic.com"],
      imgSrc: ["'self'", "data:", "https:"],
      connectSrc: ["'self'", "https://accounts.google.com", "https://www.googleapis.com"],
      frameSrc: ["https://accounts.google.com"]
    }
  },
  crossOriginOpenerPolicy: { policy: "same-origin-allow-popups" },
  crossOriginEmbedderPolicy: false,
  referrerPolicy: { policy: "strict-origin-when-cross-origin" }
}));
*/

app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || '*',
  credentials: true
}));

app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Rate limiting
const limiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 100,
  message: { error: 'Demasiadas peticiones, intente más tarde' }
});
app.use('/api/', limiter);

// Configuración de Multer para uploads
const storage = multer.memoryStorage();
const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB
  fileFilter: (req, file, cb) => {
    const allowedMimes = [
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'application/vnd.ms-excel',
      'application/octet-stream'
    ];
    const allowedExts = ['.xlsx', '.xls'];
    const ext = path.extname(file.originalname).toLowerCase();

    if (allowedMimes.includes(file.mimetype) || allowedExts.includes(ext)) {
      cb(null, true);
    } else {
      cb(new Error('Solo se permiten archivos Excel (.xlsx, .xls)'));
    }
  }
});

// Servir archivos estáticos
app.use(express.static('public'));

// Validación de errores
const validate = (req, res, next) => {
  const errors = validationResult(req);
  if (!errors.isEmpty()) {
    return res.status(400).json({
      error: 'Datos inválidos',
      details: errors.array()
    });
  }
  next();
};

// ============================================
// INICIALIZACIÓN DE FIREBASE
// ============================================

let firebaseInitialized = false;

app.use(async (req, res, next) => {
  if (!firebaseInitialized) {
    try {
      initializeFirebase();
      firebaseInitialized = true;
    } catch (error) {
      console.error('Error inicializando Firebase:', error);
      return res.status(500).json({ error: 'Error de configuración del servidor' });
    }
  }
  next();
});

// ============================================
// RUTAS PÚBLICAS
// ============================================

// Health check
app.get('/health', (req, res) => {
  res.json({
    status: 'ok',
    timestamp: new Date().toISOString(),
    version: '1.0.0'
  });
});

// Configuración para Google Sign-In (público)
app.get('/api/config', (req, res) => {
  res.json({
    googleClientId: process.env.GOOGLE_CLIENT_ID || ''
  });
});

// ============================================
// RUTAS PROTEGIDAS
// ============================================

// Subir Excel y procesar
app.post('/api/upload-excel',
  authMiddleware,
  upload.single('file'),
  async (req, res) => {
    try {
      if (!req.file) {
        return res.status(400).json({ error: 'No se proporcionó archivo' });
      }

      const vehicles = processExcelBuffer(req.file.buffer);

      if (vehicles.length === 0) {
        return res.status(400).json({
          error: 'No se encontraron vehículos válidos en el Excel'
        });
      }

      // Agregar metadata de importación
      const vehiclesWithMeta = vehicles.map(v => ({
        ...v,
        importedBy: req.user.email,
        importedAt: new Date().toISOString()
      }));

      const result = await vehicleService.saveVehicles(vehiclesWithMeta);

      res.json({
        success: true,
        message: `${result.count} vehículos importados correctamente`,
        count: result.count,
        importedBy: req.user.email
      });
    } catch (error) {
      console.error('Error procesando Excel:', error);
      res.status(500).json({
        error: 'Error procesando archivo',
        message: error.message
      });
    }
  }
);

// Buscar por VIN de 6 dígitos
app.get('/api/search',
  authMiddleware,
  query('vin').optional().isString().isLength({ min: 1, max: 20 }),
  query('q').optional().isString().isLength({ min: 1, max: 50 }),
  validate,
  async (req, res) => {
    try {
      const { vin, q } = req.query;

      let vehicles = [];

      if (vin) {
        // Búsqueda exacta por vin6
        vehicles = await vehicleService.searchByVin6(vin);
      } else if (q) {
        // Búsqueda parcial
        vehicles = await vehicleService.searchByPartialVin(q);
      } else {
        return res.status(400).json({
          error: 'Parámetro requerido: vin o q'
        });
      }

      res.json({
        success: true,
        count: vehicles.length,
        vehicles
      });
    } catch (error) {
      console.error('Error en búsqueda:', error);
      res.status(500).json({
        error: 'Error en búsqueda',
        message: error.message
      });
    }
  }
);

// Actualizar comentario
app.put('/api/comment/:id',
  authMiddleware,
  param('id').isString().notEmpty(),
  body('comentario').isString().isLength({ max: 1000 }),
  validate,
  async (req, res) => {
    try {
      const { id } = req.params;
      const { comentario } = req.body;

      const result = await vehicleService.updateComment(id, comentario);

      res.json({
        success: true,
        message: 'Comentario actualizado',
        id,
        updatedBy: req.user.email
      });
    } catch (error) {
      console.error('Error actualizando comentario:', error);

      if (error.message === 'Vehículo no encontrado') {
        return res.status(404).json({ error: error.message });
      }

      res.status(500).json({
        error: 'Error actualizando comentario',
        message: error.message
      });
    }
  }
);

// Obtener vehículo por ID
app.get('/api/vehicle/:id',
  authMiddleware,
  param('id').isString().notEmpty(),
  validate,
  async (req, res) => {
    try {
      const vehicle = await vehicleService.getVehicleById(req.params.id);

      if (!vehicle) {
        return res.status(404).json({ error: 'Vehículo no encontrado' });
      }

      res.json({ success: true, vehicle });
    } catch (error) {
      console.error('Error obteniendo vehículo:', error);
      res.status(500).json({
        error: 'Error obteniendo vehículo',
        message: error.message
      });
    }
  }
);

// Listar vehículos con filtros avanzados
app.get('/api/vehicles',
  authMiddleware,
  query('limit').optional().isInt({ min: 1, max: 10000 }),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('marca').optional().isString(),
  query('nave').optional().isString(),
  query('q').optional().isString(),
  validate,
  async (req, res) => {
    try {
      const limit = parseInt(req.query.limit) || 1000;
      const { startDate, endDate, marca, nave, q } = req.query;

      // Obtener todos (o un límite alto) y filtrar en memoria 
      // (Nota: Idealmente esto se haría a nivel de DB query, pero con Firestore 
      // y la estructura actual, filtrar en memoria es aceptable para <10k registros)
      let vehicles = await vehicleService.getAllVehicles(limit);

      if (startDate) {
        vehicles = vehicles.filter(v => v.createdAt >= startDate);
      }
      if (endDate) {
        vehicles = vehicles.filter(v => v.createdAt <= endDate);
      }
      if (marca) {
        vehicles = vehicles.filter(v => v.marca && v.marca.toLowerCase() === marca.toLowerCase());
      }
      if (nave) {
        vehicles = vehicles.filter(v => v.nave && v.nave.toLowerCase() === nave.toLowerCase());
      }
      if (q) {
        const queryLower = q.toLowerCase();
        vehicles = vehicles.filter(v =>
          (v.pedido && v.pedido.toLowerCase().includes(queryLower)) ||
          (v.vinCompleto && v.vinCompleto.toLowerCase().includes(queryLower)) ||
          (v.vin6 && String(v.vin6).toLowerCase().includes(queryLower)) ||
          (v.marca && v.marca.toLowerCase().includes(queryLower)) ||
          (v.modelo && v.modelo.toLowerCase().includes(queryLower))
        );
      }

      res.json({
        success: true,
        count: vehicles.length,
        vehicles
      });
    } catch (error) {
      console.error('Error listando vehículos:', error);
      res.status(500).json({
        error: 'Error listando vehículos',
        message: error.message
      });
    }
  }
);

// Enviar Excel por Correo
app.post('/api/send-email-excel',
  authMiddleware,
  body('email').isEmail(),
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('marca').optional().isString(),
  query('nave').optional().isString(),
  query('q').optional().isString(),
  validate,
  async (req, res) => {
    try {
      const { email } = req.body;
      const { startDate, endDate, marca, nave, q } = req.query;

      // Obtener y filtrar vehículos
      let vehicles = await vehicleService.getAllVehicles();

      if (startDate) vehicles = vehicles.filter(v => v.createdAt >= startDate);
      if (endDate) {
        const endFilter = endDate.length === 10 ? `${endDate}T23:59:59.999Z` : endDate;
        vehicles = vehicles.filter(v => v.createdAt <= endFilter);
      }
      if (marca) vehicles = vehicles.filter(v => v.marca && v.marca.toLowerCase() === marca.toLowerCase());
      if (nave) vehicles = vehicles.filter(v => v.nave && v.nave.toLowerCase() === nave.toLowerCase());
      if (q) {
        const queryLower = q.toLowerCase();
        vehicles = vehicles.filter(v =>
          (v.pedido && v.pedido.toLowerCase().includes(queryLower)) ||
          (v.vinCompleto && v.vinCompleto.toLowerCase().includes(queryLower)) ||
          (v.vin6 && String(v.vin6).toLowerCase().includes(queryLower)) ||
          (v.marca && v.marca.toLowerCase().includes(queryLower)) ||
          (v.modelo && v.modelo.toLowerCase().includes(queryLower))
        );
      }

      if (vehicles.length === 0) {
        return res.status(404).json({ error: 'No hay vehículos para enviar con los filtros actuales' });
      }

      const buffer = generateExcelBuffer(vehicles);
      const filename = `vehiculos_${new Date().toISOString().split('T')[0]}.xlsx`;

      await require('./services/emailService').sendExcelEmail(email, buffer, filename);

      res.json({ success: true, message: 'Correo enviado correctamente a ' + email });
    } catch (error) {
      console.error('Error enviando correo:', error);
      res.status(500).json({
        error: 'Error enviando correo',
        message: error.message
      });
    }
  }
);

// Exportar Excel
app.get('/api/export-excel',
  authMiddleware,
  query('startDate').optional().isISO8601(),
  query('endDate').optional().isISO8601(),
  query('marca').optional().isString(),
  query('nave').optional().isString(),
  query('q').optional().isString(),
  validate,
  async (req, res) => {
    try {
      const { startDate, endDate, marca, nave, q } = req.query;

      // Obtener todos para filtrar en memoria
      let vehicles = await vehicleService.getAllVehicles();

      // Aplicar mismos filtros que en el listado
      if (startDate) {
        vehicles = vehicles.filter(v => v.createdAt >= startDate);
      }
      if (endDate) {
        vehicles = vehicles.filter(v => v.createdAt <= endDate);
      }
      if (marca) {
        vehicles = vehicles.filter(v => v.marca && v.marca.toLowerCase() === marca.toLowerCase());
      }
      if (nave) {
        vehicles = vehicles.filter(v => v.nave && v.nave.toLowerCase() === nave.toLowerCase());
      }
      if (q) {
        const queryLower = q.toLowerCase();
        vehicles = vehicles.filter(v =>
          (v.pedido && v.pedido.toLowerCase().includes(queryLower)) ||
          (v.vinCompleto && v.vinCompleto.toLowerCase().includes(queryLower)) ||
          (v.vin6 && String(v.vin6).toLowerCase().includes(queryLower)) ||
          (v.marca && v.marca.toLowerCase().includes(queryLower)) ||
          (v.modelo && v.modelo.toLowerCase().includes(queryLower))
        );
      }

      if (vehicles.length === 0) {
        return res.status(404).json({
          error: 'No hay vehículos para exportar con los filtros actuales'
        });
      }

      const buffer = generateExcelBuffer(vehicles);

      const filename = `vehiculos_${new Date().toISOString().split('T')[0]}.xlsx`;

      res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
      res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
      res.setHeader('Content-Length', buffer.length);

      res.send(buffer);
    } catch (error) {
      console.error('Error exportando Excel:', error);
      res.status(500).json({
        error: 'Error generando Excel',
        message: error.message
      });
    }
  }
);

// Estadísticas
app.get('/api/stats',
  authMiddleware,
  async (req, res) => {
    try {
      const stats = await vehicleService.getStats();
      res.json({ success: true, ...stats });
    } catch (error) {
      console.error('Error obteniendo estadísticas:', error);
      res.status(500).json({
        error: 'Error obteniendo estadísticas',
        message: error.message
      });
    }
  }
);

// Eliminar todos los vehículos (con precaución)
app.delete('/api/vehicles/all',
  authMiddleware,
  async (req, res) => {
    try {
      const result = await vehicleService.deleteAllVehicles();

      res.json({
        success: true,
        message: result.message,
        deletedBy: req.user.email
      });
    } catch (error) {
      console.error('Error eliminando vehículos:', error);
      res.status(500).json({
        error: 'Error eliminando vehículos',
        message: error.message
      });
    }
  }
);

// ============================================
// MANEJO DE ERRORES
// ============================================

// Error de Multer
app.use((error, req, res, next) => {
  if (error instanceof multer.MulterError) {
    if (error.code === 'LIMIT_FILE_SIZE') {
      return res.status(400).json({
        error: 'Archivo demasiado grande (máx 10MB)'
      });
    }
    return res.status(400).json({ error: error.message });
  }

  if (error.message.includes('Solo se permiten')) {
    return res.status(400).json({ error: error.message });
  }

  next(error);
});

// Error general
app.use((error, req, res, next) => {
  console.error('Error no manejado:', error);
  res.status(500).json({
    error: 'Error interno del servidor',
    message: process.env.NODE_ENV === 'development' ? error.message : undefined
  });
});

// 404
app.use((req, res) => {
  res.status(404).json({ error: 'Ruta no encontrada' });
});

// ============================================
// INICIAR SERVIDOR
// ============================================

app.listen(PORT, () => {
  console.log(`🚗 Vehicle Manager corriendo en puerto ${PORT}`);
  console.log(`📍 Ambiente: ${process.env.NODE_ENV || 'development'}`);
});

module.exports = app;
