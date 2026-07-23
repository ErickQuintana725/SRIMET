const path = require('path');

require('dotenv').config({
  path: path.join(__dirname, 'src', '.env'),
});

const app = require('./src/app');

const PORT = Number(process.env.PORT) || 3001;

app.listen(PORT, '0.0.0.0', () => {
  console.log('');
  console.log('SRIMET iniciado correctamente');
  console.log(`En esta computadora: http://localhost:${PORT}`);
  console.log(`En otros equipos: http://TU_IP:${PORT}`);
  console.log('');
});