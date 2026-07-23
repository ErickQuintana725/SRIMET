const crypto = require('crypto');
const pool = require('../config/db');

const generarCandidatoClave = () => {
  const letras = Array.from(
    { length: 2 },
    () =>
      String.fromCharCode(
        65 + crypto.randomInt(0, 26)
      )
  ).join('');

  const numeros = String(
    crypto.randomInt(0, 1_000_000)
  ).padStart(6, '0');

  return `${letras}-${numeros}`;
};

const ejecutar = async () => {
  const client = await pool.connect();
  let codigoSalida = 0;

  try {
    await client.query('BEGIN');

    const result = await client.query(
      `SELECT folio
       FROM reservaciones
       ORDER BY folio ASC`
    );

    const clavesGeneradas = new Set();

    for (const reservacion of result.rows) {
      let clave;

      do {
        clave = generarCandidatoClave();
      } while (clavesGeneradas.has(clave));

      clavesGeneradas.add(clave);

      await client.query(
        `UPDATE reservaciones
         SET folio_publico = $1
         WHERE folio = $2`,
        [clave, reservacion.folio]
      );
    }

    await client.query('COMMIT');

    console.log(
      `✅ Se generaron ${result.rows.length} claves públicas nuevas.`
    );
  } catch (error) {
    codigoSalida = 1;

    await client.query('ROLLBACK');

    console.error(
      '❌ No fue posible regenerar las claves:',
      error.message
    );
  } finally {
    client.release();

    setTimeout(
      () => process.exit(codigoSalida),
      100
    );
  }
};

ejecutar();