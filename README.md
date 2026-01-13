# 🚗 Vehicle Manager

Sistema de gestión de vehículos con carga de Excel, búsqueda por VIN y exportación.

## 📋 Características

- ✅ Autenticación con Google Sign-In
- ✅ Carga de archivos Excel con mapeo automático de columnas
- ✅ Almacenamiento en Firebase Firestore
- ✅ Búsqueda por VIN de 6 dígitos
- ✅ Edición de comentarios por vehículo
- ✅ Exportación a Excel con todos los datos
- ✅ Desplegable en Cloud Run

## 🛠️ Requisitos Previos

1. **Node.js 18+**
2. **Proyecto en Google Cloud Platform** con:
   - Firebase/Firestore habilitado
   - OAuth 2.0 configurado
   - Cloud Run (para despliegue)

## ⚙️ Configuración

### 1. Crear proyecto en Google Cloud

```bash
# Crear proyecto (o usar uno existente)
gcloud projects create vehicle-manager-prod --name="Vehicle Manager"

# Seleccionar proyecto
gcloud config set project vehicle-manager-prod
```

### 2. Habilitar APIs necesarias

```bash
gcloud services enable \
  firestore.googleapis.com \
  run.googleapis.com \
  cloudbuild.googleapis.com \
  artifactregistry.googleapis.com
```

### 3. Crear base de datos Firestore

```bash
gcloud firestore databases create --location=us-central1
```

### 4. Configurar OAuth 2.0

1. Ir a [Google Cloud Console > APIs & Services > Credentials](https://console.cloud.google.com/apis/credentials)
2. Crear **OAuth 2.0 Client ID** tipo "Web application"
3. Agregar orígenes autorizados:
   - `http://localhost:8080` (desarrollo)
   - `https://tu-servicio-cloudrun.run.app` (producción)
4. Copiar el **Client ID**

### 5. Crear cuenta de servicio para Firebase

```bash
# Crear cuenta de servicio
gcloud iam service-accounts create vehicle-manager-sa \
  --display-name="Vehicle Manager Service Account"

# Asignar permisos de Firestore
gcloud projects add-iam-policy-binding vehicle-manager-prod \
  --member="serviceAccount:vehicle-manager-sa@vehicle-manager-prod.iam.gserviceaccount.com" \
  --role="roles/datastore.user"

# Descargar credenciales (solo para desarrollo local)
gcloud iam service-accounts keys create firebase-credentials.json \
  --iam-account=vehicle-manager-sa@vehicle-manager-prod.iam.gserviceaccount.com
```

### 6. Configurar variables de entorno

```bash
cp .env.example .env
```

Editar `.env`:

```env
PORT=8080
NODE_ENV=development
GOOGLE_CLIENT_ID=tu-client-id.apps.googleusercontent.com
GOOGLE_APPLICATION_CREDENTIALS=./firebase-credentials.json
```

## 🚀 Ejecución Local

### Instalar dependencias

```bash
npm install
```

### Ejecutar en desarrollo

```bash
npm run dev
```

### Ejecutar en producción local

```bash
npm start
```

Acceder a: http://localhost:8080

## 🐳 Docker

### Construir imagen

```bash
docker build -t vehicle-manager .
```

### Ejecutar contenedor

```bash
docker run -p 8080:8080 \
  -e GOOGLE_CLIENT_ID="tu-client-id" \
  -e FIREBASE_CONFIG='{"type":"service_account",...}' \
  vehicle-manager
```

## ☁️ Despliegue en Cloud Run

### Opción 1: Despliegue directo desde código

```bash
gcloud run deploy vehicle-manager \
  --source . \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars="GOOGLE_CLIENT_ID=tu-client-id" \
  --set-env-vars="NODE_ENV=production"
```

### Opción 2: Construir y desplegar imagen

```bash
# Configurar Artifact Registry
gcloud artifacts repositories create vehicle-manager \
  --repository-format=docker \
  --location=us-central1

# Construir con Cloud Build
gcloud builds submit --tag us-central1-docker.pkg.dev/vehicle-manager-prod/vehicle-manager/app

# Desplegar en Cloud Run
gcloud run deploy vehicle-manager \
  --image us-central1-docker.pkg.dev/vehicle-manager-prod/vehicle-manager/app \
  --platform managed \
  --region us-central1 \
  --allow-unauthenticated \
  --set-env-vars="GOOGLE_CLIENT_ID=tu-client-id"
```

### Configurar secretos (recomendado para producción)

```bash
# Crear secreto con credenciales de Firebase
gcloud secrets create firebase-config \
  --data-file=firebase-credentials.json

# Dar acceso al servicio de Cloud Run
gcloud secrets add-iam-policy-binding firebase-config \
  --member="serviceAccount:PROJECT_NUMBER-compute@developer.gserviceaccount.com" \
  --role="roles/secretmanager.secretAccessor"

# Desplegar con secreto montado
gcloud run deploy vehicle-manager \
  --image us-central1-docker.pkg.dev/vehicle-manager-prod/vehicle-manager/app \
  --set-secrets="FIREBASE_CONFIG=firebase-config:latest"
```

## 📁 Estructura del Proyecto

```
vehicle-manager/
├── server.js              # Servidor Express principal
├── firebase.js            # Configuración de Firebase
├── middleware/
│   └── auth.js            # Middleware de autenticación
├── services/
│   ├── excelService.js    # Procesamiento de Excel
│   └── vehicleService.js  # Operaciones con Firestore
├── public/
│   └── index.html         # Frontend
├── package.json
├── Dockerfile
├── .env.example
└── README.md
```

## 🔌 API Endpoints

| Método | Endpoint | Descripción |
|--------|----------|-------------|
| GET | `/health` | Health check |
| GET | `/api/config` | Configuración pública |
| POST | `/api/upload-excel` | Subir y procesar Excel |
| GET | `/api/search?vin=XXXXXX` | Buscar por VIN de 6 dígitos |
| PUT | `/api/comment/:id` | Actualizar comentario |
| GET | `/api/vehicle/:id` | Obtener vehículo por ID |
| GET | `/api/vehicles` | Listar todos los vehículos |
| GET | `/api/export-excel` | Descargar Excel con datos |
| GET | `/api/stats` | Estadísticas |
| DELETE | `/api/vehicles/all` | Eliminar todos (¡precaución!) |

## 🔒 Seguridad

- Autenticación obligatoria con Google Sign-In
- Tokens JWT verificados con Firebase Auth
- Rate limiting (100 req/15min)
- Helmet para headers de seguridad
- Validación de inputs con express-validator
- CORS configurable
- Usuario no-root en Docker

## 📊 Formato del Excel de Entrada

El sistema detecta automáticamente las columnas. Nombres soportados:

| Campo | Nombres aceptados |
|-------|-------------------|
| pedido | PEDIDO, ORDEN, ORDER |
| tipoVehiculo | TIPO, TIPO VEHICULO |
| marca | MARCA, BRAND |
| modelo | MODELO, MODEL |
| vinCompleto | VIN, VIN_COMPLETO |
| cajon | CAJON, CAJÓN, BOX |
| despacho | DESPA, DESPACHO |
| colorExterior | COLOR EXTERIOR, COLOR |
| numeroMotor | NRO.MOTOR, MOTOR |
| serie | SERIE, SERIAL |

## 🐛 Troubleshooting

### Error: "Token inválido"
- Verificar que el `GOOGLE_CLIENT_ID` sea correcto
- Verificar que el origen esté autorizado en OAuth

### Error: "Firebase no inicializado"
- Verificar credenciales en `GOOGLE_APPLICATION_CREDENTIALS` o `FIREBASE_CONFIG`
- Verificar que la cuenta de servicio tenga permisos de Firestore

### Excel no importa datos
- Verificar que el Excel tenga headers reconocibles
- El sistema busca headers en las primeras 20 filas

## 📝 Licencia

MIT
