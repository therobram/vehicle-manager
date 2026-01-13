const XLSX = require('xlsx');

/**
 * Mapeo flexible de columnas Excel a campos del modelo
 * Soporta variaciones en nombres de columnas
 */
const COLUMN_MAPPINGS = {
  pedido: ['PEDIDO', 'ORDEN', 'ORDER', 'NRO_PEDIDO'],
  tipoVehiculo: ['TIPO', 'TIPO VEHICULO', 'TIPO_VEHICULO', 'TYPE'],
  marca: ['MARCA', 'BRAND', 'FABRICANTE'],
  modelo: ['MODELO', 'MODEL'],
  vinCompleto: ['VIN', 'VIN_COMPLETO', 'NUMERO_VIN'],
  cajon: ['CAJON', 'CAJÓN', 'BOX', 'SLOT'],
  despacho: ['DESPA', 'DESPACHO', 'DISPATCH', 'NRO_DESPACHO'],
  colorExterior: ['COLOR EXTERIOR', 'COLOR_EXTERIOR', 'COLOR', 'EXTERIOR_COLOR'],
  numeroMotor: ['NRO.MOTOR', 'NRO_MOTOR', 'MOTOR', 'ENGINE_NUMBER'],
  serie: ['SERIE', 'SERIAL', 'NUMERO_SERIE'],
  tramite: ['TRAM', 'TRAMITE', 'TRÁMITE'],
  cajonOriginal: ['CJORG', 'CAJON_ORIGINAL']
};

/**
 * Encuentra el índice de la fila de headers
 * @param {Array} data - Datos del Excel
 * @returns {number} - Índice de la fila de headers
 */
function findHeaderRow(data) {
  for (let i = 0; i < Math.min(data.length, 20); i++) {
    const row = data[i];
    if (!row) continue;

    const values = Object.values(row).map(v =>
      String(v || '').toUpperCase().trim()
    );

    // Buscar palabras clave típicas de headers
    const hasVin = values.some(v => v.includes('VIN'));
    const hasPedido = values.some(v => v.includes('PEDIDO') || v.includes('ORDEN'));
    const hasModelo = values.some(v => v.includes('MODELO') || v.includes('MODEL'));

    if ((hasVin && hasPedido) || (hasVin && hasModelo) || (hasPedido && hasModelo)) {
      return i;
    }
  }
  return 0; // Default: primera fila es header
}

/**
 * Mapea nombre de columna del Excel al campo del modelo
 * @param {string} columnName - Nombre de la columna en Excel
 * @returns {string|null} - Nombre del campo o null
 */
function mapColumnToField(columnName) {
  const normalized = String(columnName || '').toUpperCase().trim();

  for (const [field, aliases] of Object.entries(COLUMN_MAPPINGS)) {
    if (aliases.some(alias => normalized.includes(alias) || alias.includes(normalized))) {
      return field;
    }
  }
  return null;
}

/**
 * Extrae los últimos 6 dígitos del VIN o Serie
 * @param {string} vin - VIN completo
 * @param {string} serie - Serie del vehículo
 * @returns {string} - Últimos 6 dígitos
 */
function extractVin6(vin, serie) {
  // Prioridad: Serie si existe, sino VIN
  const source = serie || vin || '';
  const cleaned = String(source).replace(/[^A-Z0-9]/gi, '');
  return cleaned.slice(-6).toUpperCase();
}

/**
 * Procesa archivo Excel y retorna array de vehículos normalizados
 * @param {Buffer} buffer - Buffer del archivo Excel
 * @returns {Array} - Array de objetos vehículo
 */
/**
 * Extrae metadatos globales (Nave, Marca) de las primeras filas
 * @param {Array} rawData - Datos crudos del Excel
 * @returns {object} - { nave, marca }
 */
function extractGlobalMetadata(rawData) {
  let nave = '';
  let marca = '';

  // Analizar primeras 5 filas buscando patrones
  for (let i = 0; i < Math.min(rawData.length, 5); i++) {
    const row = rawData[i] || [];
    const rowStr = row.join(' ').toUpperCase();

    // Buscar MARCA (asumimos que está en la primera fila o es un valor solitario al inicio)
    // Ejemplo: fila 1 solo tiene "M BENZ"
    if (i === 0 && row.length > 0) {
      // Tomamos el primer valor no vacío de la primera fila como posible Marca
      const candidate = row.find(cell => cell && String(cell).trim().length > 0);
      if (candidate) {
        marca = String(candidate).trim().toUpperCase();
      }
    }

    // Buscar NAVE (patrón "NAVE : NOMBRE")
    if (rowStr.includes('NAVE')) {
      // Intentar encontrar la celda exacta o parsear el string
      const naveCell = row.find(cell => String(cell).toUpperCase().includes('NAVE'));
      if (naveCell) {
        const parts = String(naveCell).toUpperCase().split(':');
        if (parts.length > 1) {
          nave = parts[1].trim();
        } else {
          // Si no hay dos puntos, mirar la siguiente celda
          const cellIndex = row.indexOf(naveCell);
          if (row[cellIndex + 1]) {
            nave = String(row[cellIndex + 1]).trim();
          }
        }
      }
    }
  }

  return { nave, marca };
}

/**
 * Procesa archivo Excel y retorna array de vehículos normalizados
 * @param {Buffer} buffer - Buffer del archivo Excel
 * @returns {Array} - Array de objetos vehículo
 */
function processExcelBuffer(buffer) {
  const workbook = XLSX.read(buffer, { type: 'buffer' });
  const sheetName = workbook.SheetNames[0];
  const worksheet = workbook.Sheets[sheetName];

  // Convertir a JSON sin headers para analizar estructura
  const rawData = XLSX.utils.sheet_to_json(worksheet, {
    header: 1,
    defval: ''
  });

  if (rawData.length === 0) {
    throw new Error('Excel vacío');
  }

  // Extraer metadatos globales
  const { nave: globalNave, marca: globalMarca } = extractGlobalMetadata(rawData);

  // Encontrar fila de headers
  const headerRowIndex = findHeaderRow(
    rawData.map(row => {
      const obj = {};
      row.forEach((cell, i) => obj[`col${i}`] = cell);
      return obj;
    })
  );

  const headerRow = rawData[headerRowIndex];
  const dataRows = rawData.slice(headerRowIndex + 1);

  // Crear mapeo de índice de columna a campo
  const columnMap = {};
  headerRow.forEach((header, index) => {
    const field = mapColumnToField(header);
    if (field) {
      columnMap[index] = field;
    }
  });

  // Procesar filas de datos
  const vehicles = [];

  for (const row of dataRows) {
    // Saltar filas vacías
    if (!row || row.every(cell => !cell || String(cell).trim() === '')) {
      continue;
    }

    const vehicle = {
      pedido: '',
      tipoVehiculo: '',
      marca: globalMarca || '', // Usar global si existe
      modelo: '',
      vinCompleto: '',
      cajon: '',
      despacho: '',
      colorExterior: '',
      numeroMotor: '',
      serie: '',
      tramite: '',
      cajonOriginal: '',
      vin6: '',
      comentario: '',
      nave: globalNave || '', // Nuevo campo
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString()
    };

    // Mapear valores de columnas
    row.forEach((cell, index) => {
      const field = columnMap[index];
      if (field && cell !== undefined && cell !== null) {
        // Si el Excel tiene columna marca explícita, sobrescribe la global
        if (field === 'marca' && String(cell).trim()) {
          vehicle[field] = String(cell).trim();
        } else if (field !== 'marca') {
          vehicle[field] = String(cell).trim();
        }
      }
    });

    // Generar vin6
    vehicle.vin6 = extractVin6(vehicle.vinCompleto, vehicle.serie);

    // Solo agregar si tiene al menos VIN o Serie
    if (vehicle.vinCompleto || vehicle.serie || vehicle.pedido) {
      vehicles.push(vehicle);
    }
  }

  return vehicles;
}

/**
 * Genera Excel desde array de vehículos
 * @param {Array} vehicles - Array de documentos de Firestore
 * @returns {Buffer} - Buffer del archivo Excel
 */
function generateExcelBuffer(vehicles) {
  const headers = [
    'PEDIDO',
    'TIPO VEHICULO',
    'MARCA',
    'MODELO',
    'VIN COMPLETO',
    'CAJON',
    'DESPACHO',
    'COLOR EXTERIOR',
    'NRO. MOTOR',
    'SERIE',
    'VIN6',
    'COMENTARIO',
    'FECHA CREACION',
    'FECHA ACTUALIZACION'
  ];

  const data = vehicles.map(v => [
    v.pedido || '',
    v.tipoVehiculo || '',
    v.marca || '',
    v.modelo || '',
    v.vinCompleto || '',
    v.cajon || '',
    v.despacho || '',
    v.colorExterior || '',
    v.numeroMotor || '',
    v.serie || '',
    v.vin6 || '',
    v.comentario || '',
    v.createdAt || '',
    v.updatedAt || ''
  ]);

  const worksheet = XLSX.utils.aoa_to_sheet([headers, ...data]);

  // Ajustar anchos de columna
  worksheet['!cols'] = [
    { wch: 12 },  // PEDIDO
    { wch: 10 },  // TIPO
    { wch: 12 },  // MARCA
    { wch: 25 },  // MODELO
    { wch: 20 },  // VIN
    { wch: 8 },   // CAJON
    { wch: 10 },  // DESPACHO
    { wch: 25 },  // COLOR
    { wch: 15 },  // MOTOR
    { wch: 10 },  // SERIE
    { wch: 8 },   // VIN6
    { wch: 40 },  // COMENTARIO
    { wch: 22 },  // FECHA CREACION
    { wch: 22 }   // FECHA ACTUALIZACION
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Vehiculos');

  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
}

module.exports = {
  processExcelBuffer,
  generateExcelBuffer,
  extractVin6
};
