const express = require('express');
const path = require('path');

const espaciosRouter = require('./routes/espacios');
const reservacionesRouter = require('./routes/reservaciones');
const adminRouter = require('./routes/admin');
const calendarioPublicoRouter = require('./routes/calendarioPublico');
const calendarioAdminRouter = require('./routes/calendarioAdmin');
const notificacionesRouter = require('./routes/notificaciones');

const app = express();

app.use(express.json());

/* =========================
   RUTAS DE LA API
   ========================= */

app.use('/api/espacios', espaciosRouter);
app.use('/api/reservaciones', reservacionesRouter);
app.use('/api/admin', adminRouter);
app.use('/api/calendario', calendarioPublicoRouter);
app.use('/api/admin/calendario', calendarioAdminRouter);
app.use('/api/notificaciones', notificacionesRouter);

/* Ruta para comprobar que la API funciona */
app.get('/api/status', (req, res) => {
  res.json({
    message: 'SRIMET API funcionando correctamente',
  });
});

/* =========================
   FRONTEND COMPILADO
   ========================= */

const frontendPath = path.join(
  __dirname,
  '..',
  'build'
);

app.use(express.static(frontendPath));

/*
 * React Router necesita devolver index.html
 * cuando se abre directamente una página como:
 * /admin
 * /reservar
 * /cancelar
 */
app.use((req, res, next) => {
  // React Router solo necesita recuperar index.html en peticiones GET.
  if (req.method !== 'GET') {
    return next();
  }

  // Evita devolver React cuando se solicita una ruta API inexistente.
  if (
    req.path === '/api' ||
    req.path.startsWith('/api/')
  ) {
    return res.status(404).json({
      error: 'Ruta de API no encontrada',
    });
  }

  res.sendFile(
    path.join(frontendPath, 'index.html'),
    (error) => {
      if (error) {
        next(error);
      }
    }
  );
});

module.exports = app;