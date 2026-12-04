const assert = require('node:assert/strict');
const { randomUUID } = require('node:crypto');
const { isDeepStrictEqual } = require('node:util');

const tables = [
  'delegacion',
  'infracciones',
  'retencion_vehiculo',
  'pago_infraccion',
  'concepto_pago',
  'pago_concepto',
  'solventacion_sin_pago',
  'liberacion_vehiculo',
  'salida_vehiculo',
  'infraccion_movimiento',
  'auditoria',
];

const uniqueKeys = {
  delegacion: [['id_region', 'nombre_delegacion']],
  infracciones: [['folio_infraccion']],
  retencion_vehiculo: [['id_infraccion']],
  pago_infraccion: [['folio_linea_captura']],
  concepto_pago: [['clave_concepto']],
  pago_concepto: [['id_pago_infraccion', 'id_concepto_pago']],
  solventacion_sin_pago: [['id_infraccion']],
  liberacion_vehiculo: [['folio_liberacion']],
  salida_vehiculo: [['id_retencion_vehiculo']],
};

const checks = {
  pago_concepto: [
    'CHK_pago_concepto_monto_positivo',
    'CHK_pago_concepto_orden_positivo',
  ],
  solventacion_sin_pago: ['chk_solventacion_sin_pago_motivo'],
  liberacion_vehiculo: ['chk_liberacion_respaldo_pago_o_solventacion'],
  salida_vehiculo: [
    'CHK_salida_vehiculo_modalidad',
    'CHK_salida_anticipada_respaldo',
  ],
};

function assertDisposableDatabase() {
  const { NODE_ENV, DB_HOST, DB_DATABASE, DB_SYNCHRONIZE, GITHUB_ACTIONS } =
    process.env;
  assert(
    NODE_ENV === 'test' &&
      ['localhost', '127.0.0.1'].includes(DB_HOST) &&
      DB_SYNCHRONIZE === 'false' &&
      (/^control_infracciones_esquema_test_[a-z0-9]+$/.test(
        DB_DATABASE ?? '',
      ) ||
        (GITHUB_ACTIONS === 'true' &&
          DB_DATABASE === 'control_infracciones_db')),
    'Usa NODE_ENV=test, DB_SYNCHRONIZE=false y PostgreSQL local desechable.',
  );
}

async function assertSchema(dataSource, runner) {
  const physicalTables = await runner.getTables(tables);
  const differences = [];
  const { driver } = dataSource;

  for (const name of tables) {
    const table = physicalTables.find((item) => item.name === name);
    assert(table, `Falta la tabla ${name}`);
    const metadata = dataSource.entityMetadatas.find(
      (item) => item.tableName === name,
    );
    assert(metadata, `Falta la entidad de ${name}`);

    assert.deepEqual(
      table.columns.map((column) => column.name).sort(),
      metadata.columns.map((column) => column.databaseName).sort(),
      `Columnas divergentes en ${name}`,
    );

    for (const column of metadata.columns) {
      const actual = table.findColumnByName(column.databaseName);
      const label = `${name}.${column.databaseName}`;
      assert.equal(
        actual.type,
        driver.normalizeType(column),
        `Tipo de ${label}`,
      );
      assert.equal(actual.length, column.length, `Longitud de ${label}`);
      assert.equal(actual.precision, column.precision, `Precision de ${label}`);
      if (column.scale !== undefined) {
        assert.equal(actual.scale, column.scale, `Escala de ${label}`);
      }
      assert.equal(
        actual.isNullable,
        column.isNullable,
        `Nulabilidad de ${label}`,
      );
      assert.equal(
        actual.isPrimary,
        column.isPrimary,
        `Llave primaria de ${label}`,
      );
      assert.equal(
        actual.isGenerated,
        column.isGenerated,
        `Generacion de ${label}`,
      );

      // PostgreSQL can retain CURRENT_TIMESTAMP while TypeORM normalizes it to now().
      const matchingDatetimeDefault =
        typeof actual.default === 'string' &&
        typeof column.default === 'function' &&
        driver.normalizeDatetimeFunction(actual.default) ===
          driver.normalizeDefault(column);
      if (
        !actual.isGenerated &&
        !matchingDatetimeDefault &&
        !driver.defaultEqual(column, actual)
      ) {
        differences.push(
          `${label}: PostgreSQL=${actual.default ?? '(sin default)'}, TypeORM=${driver.normalizeDefault(column) ?? '(sin default)'}`,
        );
      }
    }

    for (const foreignKey of metadata.foreignKeys) {
      const expectedDelete =
        name === 'pago_concepto' &&
        isDeepStrictEqual(foreignKey.columnNames, ['id_pago_infraccion'])
          ? 'CASCADE'
          : 'RESTRICT';
      assert(
        table.foreignKeys.some(
          (actual) =>
            actual.onUpdate === 'CASCADE' &&
            actual.onDelete === expectedDelete &&
            isDeepStrictEqual(actual.columnNames, foreignKey.columnNames) &&
            actual.referencedTableName ===
              foreignKey.referencedEntityMetadata.tableName &&
            isDeepStrictEqual(
              actual.referencedColumnNames,
              foreignKey.referencedColumnNames,
            ),
        ),
        `Llave foranea ausente o con acciones distintas en ${name}(${foreignKey.columnNames.join(', ')})`,
      );
    }

    const uniqueConstraints = [
      ...table.uniques,
      ...table.indices.filter((index) => index.isUnique && !index.where),
    ];
    for (const columns of uniqueKeys[name] ?? []) {
      assert(
        uniqueConstraints.some((item) =>
          isDeepStrictEqual([...item.columnNames].sort(), [...columns].sort()),
        ),
        `Falta unicidad en ${name}(${columns.join(', ')})`,
      );
    }

    for (const check of checks[name] ?? []) {
      assert(
        table.checks.some((item) => item.name === check),
        `Falta ${check}`,
      );
    }
  }

  const invalidConstraints = await runner.query(
    `SELECT c.conname
      FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid
      WHERE t.relnamespace = current_schema()::regnamespace
        AND t.relname = ANY($1) AND NOT c.convalidated`,
    [tables],
  );
  assert.deepEqual(
    invalidConstraints,
    [],
    'Hay restricciones fisicas sin validar',
  );
  const invalidIndexes = await runner.query(
    `SELECT indexrelid::regclass::text AS name
      FROM pg_index i
      JOIN pg_class t ON t.oid = i.indrelid
      WHERE t.relnamespace = current_schema()::regnamespace
        AND t.relname = ANY($1) AND i.indisunique AND NOT i.indisvalid`,
    [tables],
  );
  assert.deepEqual(invalidIndexes, [], 'Hay indices unicos invalidos');
  assert.equal(differences.length, 0, differences.join('\n'));
  console.log(`Esquema verificado para ${tables.length} tablas operativas`);
}

async function createFixture(runner) {
  const suffix = randomUUID().slice(0, 12);
  const cases = ['PAGO', 'SIN-PAGO', 'ANTICIPADA'].map(
    (caseName) => `ESQUEMA-${caseName}-${suffix}`,
  );

  const rows = await runner.query(
    `WITH
      actor AS (
        INSERT INTO usuarios (id_rol, nombre_usuario, email, password_hash, activo)
        SELECT id_rol, 'Prueba de esquema', $1, 'cuenta de prueba inactiva', FALSE
        FROM rol WHERE nombre_rol = 'ADMIN' RETURNING id_usuario
      ),
      zona AS (
        INSERT INTO region (nombre_region) VALUES ($2) RETURNING id_region
      ),
      delegacion_prueba AS (
        INSERT INTO delegacion (id_region, nombre_delegacion)
        SELECT id_region, $2 FROM zona RETURNING id_delegacion
      ),
      sitio AS (
        INSERT INTO lugar_infraccion (nombre_lugar_infraccion)
        VALUES ($2) RETURNING id_lugar_infraccion
      ),
      persona AS (
        INSERT INTO infractor (id_sexo, nombre)
        SELECT MIN(id_sexo), $2 FROM sexo RETURNING id_infractor
      ),
      clase AS (
        INSERT INTO clase_vehiculo (nombre_clase_vehiculo) VALUES ($2)
        RETURNING id_clase_vehiculo
      ),
      marca AS (
        INSERT INTO marca_vehiculo (nombre_marca_vehiculo) VALUES ($2)
        RETURNING id_marca_vehiculo
      ),
      linea AS (
        INSERT INTO linea_vehiculo (id_marca_vehiculo, nombre_linea_vehiculo)
        SELECT id_marca_vehiculo, $2 FROM marca RETURNING id_linea_vehiculo
      ),
      servicio_prueba AS (
        INSERT INTO servicio (nombre_servicio) VALUES ($2) RETURNING id_servicio
      ),
      auto AS (
        INSERT INTO vehiculo (id_clase_vehiculo, id_linea_vehiculo, id_servicio)
        SELECT id_clase_vehiculo, id_linea_vehiculo, id_servicio
        FROM clase, linea, servicio_prueba RETURNING id_vehiculo
      ),
      encierro_prueba AS (
        INSERT INTO encierro (nombre_encierro) VALUES ($2) RETURNING id_encierro
      ),
      expedientes AS (
        INSERT INTO infracciones (
          id_infractor, id_delegacion, id_vehiculo, id_lugar_infraccion,
          id_tipo_procedimiento, id_estatus_infraccion, id_usuario_captura,
          folio_infraccion, fecha_infraccion, hora_infraccion
        )
        SELECT id_infractor, id_delegacion, id_vehiculo, id_lugar_infraccion,
          id_tipo_procedimiento, id_estatus_infraccion, id_usuario,
          folio, CURRENT_DATE, LOCALTIME
        FROM persona, delegacion_prueba, auto, sitio, tipo_procedimiento,
          estatus_infraccion, actor, unnest($3::text[]) AS folio
        WHERE clave_tipo_procedimiento = 'INFRACCION' AND nombre_estatus = 'CAPTURADA'
        RETURNING id_infraccion, folio_infraccion
      )
      SELECT * FROM expedientes, actor, encierro_prueba`,
    [`schema-${suffix}@example.test`, `ESQUEMA-${suffix}`, cases],
  );
  assert.equal(
    rows.length,
    cases.length,
    'Deben crearse los tres expedientes de prueba',
  );
  return cases.map((folio) =>
    rows.find((row) => row.folio_infraccion === folio),
  );
}

async function assertRejected(runner, sql, params, code, constraint) {
  await runner.startTransaction();
  try {
    await assert.rejects(runner.query(sql, params), {
      code,
      ...(constraint && { constraint }),
    });
  } finally {
    await runner.rollbackTransaction();
  }
}

async function assertMovementAuditMigration(runner) {
  const { AddMovementAuditInstants2040000000000 } = require(
    '../dist/database/migrations/2040000000000-AddMovementAuditInstants'
  );
  const migration = new AddMovementAuditInstants2040000000000();

  await runner.startTransaction();
  try {
    // Las tablas temporales aíslan una copia mínima del esquema anterior.
    await runner.query(`
      CREATE TEMP TABLE infraccion_movimiento (fecha_movimiento timestamp NOT NULL);
      CREATE TEMP TABLE auditoria (created_at timestamptz NOT NULL DEFAULT now());
      INSERT INTO infraccion_movimiento VALUES (timestamp '2026-12-03 19:30:45');
      INSERT INTO auditoria VALUES (timestamptz '2026-12-04 01:30:45+00');
      SET LOCAL TIME ZONE 'Asia/Tokyo';
    `);
    await migration.up(runner);

    const [historico] = await runner.query(`
      SELECT fecha_movimiento = timestamp '2026-12-03 19:30:45' AS intacta,
        fecha_movimiento_instante, fecha_registro
      FROM infraccion_movimiento
    `);
    assert.deepEqual(historico, {
      intacta: true,
      fecha_movimiento_instante: null,
      fecha_registro: null,
    });
    const [audit] = await runner.query('SELECT created_at FROM auditoria');
    assert.equal(audit.created_at.toISOString(), '2026-12-04T01:30:45.000Z');
    const [nuevo] = await runner.query(`
      INSERT INTO infraccion_movimiento (fecha_movimiento, fecha_movimiento_instante)
      VALUES (timestamp '2026-12-03 19:30:45', timestamptz '2026-12-03 19:30:45-06')
      RETURNING fecha_movimiento_instante, fecha_registro
    `);
    assert.equal(nuevo.fecha_movimiento_instante.toISOString(), '2026-12-04T01:30:45.000Z');
    assert.ok(nuevo.fecha_registro instanceof Date);
    await assert.rejects(migration.down(runner), /eliminaría fechas registradas/);
    console.log('Bitácora: migración conserva el historial y bloquea la pérdida de instantes nuevos');
  } finally {
    await runner.rollbackTransaction();
  }
}

async function assertMovementAndAudit(runner, fixture, paymentId) {
  // Diferenciar el inicio de la transacción del instante de cada escritura.
  const [{ inicio }] = await runner.query('SELECT transaction_timestamp() AS inicio');
  await runner.query('SELECT pg_sleep(0.025)');
  const [movement] = await runner.query(
    `INSERT INTO infraccion_movimiento
      (id_infraccion, id_estatus_infraccion, id_usuario, accion, fecha_movimiento, fecha_movimiento_instante)
      SELECT $1, id_estatus_infraccion, $2, 'PAGO_REGISTRADO',
        timestamp '2026-11-24 08:00:00', timestamptz '2026-11-24 08:00:00-06'
      FROM estatus_infraccion WHERE nombre_estatus = 'PAGADA'
      RETURNING id_infraccion, accion, fecha_registro,
        fecha_movimiento_instante AT TIME ZONE 'UTC' = timestamp '2026-11-24 14:00:00' AS conserva_instante`,
    [fixture.id_infraccion, fixture.id_usuario],
  );
  assert.equal(movement.id_infraccion, fixture.id_infraccion);
  assert.equal(movement.accion, 'PAGO_REGISTRADO');
  assert.equal(movement.conserva_instante, true);
  assert.ok(movement.fecha_registro instanceof Date);
  assert.ok(movement.fecha_registro > inicio, 'El movimiento no debe heredar la hora de inicio de transacción');
  await runner.query('SELECT pg_sleep(0.025)');

  const payload = {
    idPagoInfraccion: paymentId,
    idInfraccion: fixture.id_infraccion,
  };
  const [audit] = await runner.query(
    `INSERT INTO auditoria (id_usuario, accion, entidad, entidad_id, despues_json)
      VALUES ($1, 'PAGO_REGISTRADO', 'pagos', $2, $3)
      RETURNING entidad_id, despues_json, created_at`,
    [fixture.id_usuario, String(paymentId), payload],
  );
  assert.deepEqual(audit, {
    entidad_id: String(paymentId),
    despues_json: payload,
    created_at: audit.created_at,
  });
  assert.ok(audit.created_at > movement.fecha_registro, 'La auditoría debe usar la hora de su propia escritura');
}

async function assertDelegacionBehavior(runner, fixtures) {
  const { AddActivoToDelegacion2010000000000 } = require(
    '../dist/database/migrations/2010000000000-AddActivoToDelegacion'
  );
  const migration = new AddActivoToDelegacion2010000000000();
  const ids = fixtures.map((fixture) => fixture.id_infraccion);

  const readDelegaciones = () => runner.query(
    `SELECT id_delegacion, id_region, nombre_delegacion
      FROM delegacion ORDER BY id_delegacion`,
  );
  const readExpedientes = () => runner.query(
    `SELECT id_infraccion, id_delegacion, folio_infraccion
      FROM infracciones WHERE id_infraccion = ANY($1::int[])
      ORDER BY id_infraccion`,
    [ids],
  );
  const readForeignKeys = () => runner.query(
    `SELECT conrelid::regclass::text AS tabla,
        conname, pg_get_constraintdef(oid) AS definicion
      FROM pg_constraint
      WHERE contype = 'f'
        AND (confrelid = 'delegacion'::regclass
          OR conrelid = 'delegacion'::regclass)
      ORDER BY conrelid::regclass::text, conname`,
  );
  const before = await readDelegaciones();
  const expedientes = await readExpedientes();
  assert.equal(expedientes.length, ids.length);
  const idDelegacion = expedientes[0].id_delegacion;
  assert(expedientes.every((row) => row.id_delegacion === idDelegacion));

  const [delegacion] = await runner.query(
    'SELECT id_region, activo FROM delegacion WHERE id_delegacion = $1',
    [idDelegacion],
  );
  assert.equal(delegacion.activo, true, 'Q5.2b-03: default true');

  const [importacion] = await runner.query(
    `INSERT INTO importacion_infracciones (
        anio, id_region, id_delegacion_default, nombre_archivo, nombre_hoja,
        estado, modo_duplicados, creado_por_usuario_id
      ) VALUES (2026, $1, $2, $3, 'INFRACCIONES', 'IMPORTADA', 'OMITIR', $4)
      RETURNING id_importacion_infracciones, id_region, id_delegacion_default`,
    [delegacion.id_region, idDelegacion, fixtures[0].folio_infraccion + '.xlsx',
      fixtures[0].id_usuario],
  );
  const readImportacion = async () => {
    const [row] = await runner.query(
      `SELECT id_importacion_infracciones, id_region, id_delegacion_default
        FROM importacion_infracciones WHERE id_importacion_infracciones = $1`,
      [importacion.id_importacion_infracciones],
    );
    return row;
  };
  const foreignKeys = await readForeignKeys();
  for (const [tabla, columna, destino, action] of [
    ['delegacion', 'id_region', 'region', 'RESTRICT'],
    ['infracciones', 'id_delegacion', 'delegacion', 'RESTRICT'],
    ['importacion_infracciones', 'id_delegacion_default', 'delegacion', 'SET NULL'],
  ]) {
    assert(
      foreignKeys.some((fk) =>
        fk.tabla === tabla &&
        fk.definicion.includes(`FOREIGN KEY (${columna}) REFERENCES ${destino}(`) &&
        fk.definicion.includes('ON UPDATE CASCADE') &&
        fk.definicion.includes(`ON DELETE ${action}`),
      ),
      `Q5.2b-05: falta la FK ${tabla}.${columna}`,
    );
  }

  // El fixture ya existe: reproducir la migracion sobre datos previos,
  // dentro de la transaccion desechable que se revierte al terminar.
  await migration.down(runner);
  assert.equal(await runner.hasColumn('delegacion', 'activo'), false);
  assert.deepEqual(await readDelegaciones(), before);
  assert.deepEqual(await readExpedientes(), expedientes);
  assert.deepEqual(await readImportacion(), importacion);

  await migration.up(runner);
  assert.equal(await runner.hasColumn('delegacion', 'activo'), true);
  assert.deepEqual(await readDelegaciones(), before, 'Q5.2b-04');
  assert.deepEqual(await readExpedientes(), expedientes);
  assert.deepEqual(await readImportacion(), importacion);
  assert.deepEqual(await readForeignKeys(), foreignKeys, 'Q5.2b-05');
  const [defaults] = await runner.query(
    'SELECT COUNT(*)::int AS total FROM delegacion WHERE activo IS DISTINCT FROM true',
  );
  assert.equal(defaults.total, 0, 'Q5.2b-03: filas existentes activas');

  await assertRejected(
    runner,
    'UPDATE delegacion SET activo = NULL WHERE id_delegacion = $1',
    [idDelegacion],
    '23502',
  );
  await runner.query(
    'UPDATE delegacion SET activo = false WHERE id_delegacion = $1',
    [idDelegacion],
  );
  const [inactiva] = await runner.query(
    'SELECT activo FROM delegacion WHERE id_delegacion = $1',
    [idDelegacion],
  );
  assert.equal(inactiva.activo, false, 'Q5.2b-06');
  assert.deepEqual(await readDelegaciones(), before);
  assert.deepEqual(await readExpedientes(), expedientes);
  assert.deepEqual(await readImportacion(), importacion);
  await assertRejected(
    runner,
    'DELETE FROM delegacion WHERE id_delegacion = $1',
    [idDelegacion],
    '23503',
  );

  await assert.rejects(
    migration.down(runner),
    /existen delegaciones inactivas/,
  );
  assert.equal(await runner.hasColumn('delegacion', 'activo'), true);
  const [preservada] = await runner.query(
    'SELECT activo FROM delegacion WHERE id_delegacion = $1',
    [idDelegacion],
  );
  assert.equal(preservada.activo, false);
  assert.deepEqual(await readExpedientes(), expedientes);
  assert.deepEqual(await readImportacion(), importacion);

  console.log(
    'Q5.2b: default, NOT NULL, referencias, desactivacion y reversion segura aprobados',
  );
}

function territorialMigration() {
  const { RegularizeTerritorialCatalog2020000000000 } = require(
    '../dist/database/migrations/2020000000000-RegularizeTerritorialCatalog'
  );
  return new RegularizeTerritorialCatalog2020000000000();
}

async function assertTerritorialMigration(runner) {
  const { CATALOGO_TERRITORIAL_V1 } = require(
    '../dist/database/migrations/territorial/catalogo-territorial-v1'
  );
  const { CATALOGO_TERRITORIAL_OFICIAL } = require(
    '../dist/modules/catalogos/constants/catalogo-territorial.constants'
  );
  assert.deepEqual(CATALOGO_TERRITORIAL_V1, CATALOGO_TERRITORIAL_OFICIAL);
  const migration = territorialMigration();
  const read = async () => ({
    regiones: await runner.query('SELECT * FROM region ORDER BY id_region'),
    delegaciones: await runner.query('SELECT * FROM delegacion ORDER BY id_delegacion'),
  });
  const assertOfficial = async (expectedTotal) => {
    const rows = await runner.query(
      'SELECT r.nombre_region, d.nombre_delegacion FROM delegacion d ' +
      'JOIN region r ON r.id_region = d.id_region WHERE d.activo',
    );
    const actual = rows.map((row) =>
      row.nombre_region + '|' + row.nombre_delegacion).sort();
    const expected = CATALOGO_TERRITORIAL_V1.flatMap((r) =>
      r.delegaciones.map((d) => r.nombreRegion + '|' + d)).sort();
    assert.deepEqual(actual, expected, 'Q5.2c-03');
    assert.equal((await read()).delegaciones.length, expectedTotal);
  };

  await runner.startTransaction();
  try {
    await assertOfficial(46);
    const initial = await read();
    await migration.up(runner);
    assert.deepEqual(await read(), initial, 'Q5.2c-10');
    await migration.down(runner);
    assert.deepEqual(await read(), { regiones: [], delegaciones: [] }, 'Q5.2c-01');

    // Reproducir las once delegaciones legadas sin usar IDs reales.
    const fixtures = await createFixture(runner);
    const [fixture] = await runner.query(
      'SELECT d.id_delegacion, d.id_region FROM delegacion d ' +
      'JOIN infracciones i ON i.id_delegacion = d.id_delegacion WHERE i.id_infraccion = $1',
      [fixtures[0].id_infraccion],
    );
    await runner.query("UPDATE region SET nombre_region = 'PLAZA' WHERE id_region = $1", [fixture.id_region]);
    await runner.query("UPDATE delegacion SET nombre_delegacion = 'CENTRO' WHERE id_delegacion = $1", [fixture.id_delegacion]);
    const ids = new Map([['PLAZA', fixture.id_region]]);
    const centros = new Map([['PLAZA', fixture.id_delegacion]]);
    for (const { nombreRegion } of CATALOGO_TERRITORIAL_V1) {
      if (nombreRegion === 'PLAZA') continue;
      const [region] = await runner.query(
        'INSERT INTO region (nombre_region) VALUES ($1) RETURNING id_region', [nombreRegion]);
      ids.set(nombreRegion, region.id_region);
      const [delegacion] = await runner.query(
        "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'CENTRO') RETURNING id_delegacion",
        [region.id_region]);
      centros.set(nombreRegion, delegacion.id_delegacion);
    }
    const [retiro] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'EL RETIRO') RETURNING id_delegacion",
      [fixture.id_region]);
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [retiro.id_delegacion, fixtures[1].id_infraccion]);
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [centros.get('CUENCA'), fixtures[2].id_infraccion]);
    const [imp] = await runner.query(
      `INSERT INTO importacion_infracciones
        (anio, id_region, id_delegacion_default, nombre_archivo, nombre_hoja, estado,
         modo_duplicados, creado_por_usuario_id, filas_importadas)
        VALUES (2026, $1, $2, $3, 'INFRACCIONES', 'IMPORTADA', 'OMITIR', $4, 3)
        RETURNING id_importacion_infracciones`,
      [fixture.id_region, fixture.id_delegacion, fixtures[0].folio_infraccion + '.xlsx',
        fixtures[0].id_usuario]);
    const readRefs = async () => ({
      infracciones: await runner.query('SELECT * FROM infracciones ORDER BY id_infraccion'),
      importaciones: await runner.query('SELECT * FROM importacion_infracciones ORDER BY id_importacion_infracciones'),
    });
    const previous = await read();
    const refs = await readRefs();
    assert.equal(previous.delegaciones.length, 11, 'Q5.2c-02');

    // Colisiones y referencias incompatibles deben fallar sin cambios.
    const [collision] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'RETIRO') RETURNING id_delegacion",
      [ids.get('VALLES CENTRALES ZONA NORTE')]);
    const duplicate = await read();
    await assert.rejects(migration.up(runner), /colision territorial/);
    assert.deepEqual(await read(), duplicate);
    await runner.query('DELETE FROM delegacion WHERE id_delegacion = $1', [collision.id_delegacion]);

    const [duplicateCentro] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, ' centro ') RETURNING id_delegacion",
      [fixture.id_region]);
    await assert.rejects(migration.up(runner), /normalizadas duplicadas/);
    await runner.query('DELETE FROM delegacion WHERE id_delegacion = $1', [duplicateCentro.id_delegacion]);
    const [wrongRegion] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'TUXTEPEC') RETURNING id_delegacion",
      [fixture.id_region]);
    await assert.rejects(migration.up(runner), /asociacion oficial incompatible/);
    await runner.query('DELETE FROM delegacion WHERE id_delegacion = $1', [wrongRegion.id_delegacion]);
    await runner.query('UPDATE importacion_infracciones SET id_delegacion_default = $1 WHERE id_importacion_infracciones = $2',
      [retiro.id_delegacion, imp.id_importacion_infracciones]);
    await assert.rejects(migration.up(runner), /importaciones incompatibles/);
    await runner.query('UPDATE importacion_infracciones SET id_delegacion_default = $1 WHERE id_importacion_infracciones = $2',
      [fixture.id_delegacion, imp.id_importacion_infracciones]);
    assert.deepEqual(await read(), previous, 'Q5.2c-08');
    assert.deepEqual(await readRefs(), refs);

    // Forzar un error despues de varias inserciones/actualizaciones.
    await runner.query(`CREATE FUNCTION q52c_test_reject() RETURNS trigger LANGUAGE plpgsql AS $q52c$
      BEGIN
        IF NEW.nombre_delegacion = 'TUXTEPEC' THEN RAISE EXCEPTION 'Q5.2c fallo inducido'; END IF;
        RETURN NEW;
      END; $q52c$`);
    await runner.query('CREATE TRIGGER q52c_test_reject BEFORE INSERT ON delegacion FOR EACH ROW EXECUTE FUNCTION q52c_test_reject()');
    await assert.rejects(migration.up(runner), /fallo inducido/);
    assert.deepEqual(await read(), previous, 'Q5.2c-11');
    assert.deepEqual(await readRefs(), refs);
    assert.equal(await runner.hasTable('regularizacion_territorial_v1'), false);
    await runner.query('DROP TRIGGER q52c_test_reject ON delegacion');
    await runner.query('DROP FUNCTION q52c_test_reject()');

    await migration.up(runner);
    await assertOfficial(55);
    const after = await read();
    assert.equal(after.delegaciones.filter((d) => !d.activo).length, 9, 'Q5.2c-04');
    assert.deepEqual(after.delegaciones.find((d) => d.id_delegacion === retiro.id_delegacion), {
      id_delegacion: retiro.id_delegacion,
      id_region: ids.get('VALLES CENTRALES ZONA NORTE'),
      nombre_delegacion: 'RETIRO', activo: true,
    }, 'Q5.2c-05');
    assert.deepEqual(await readRefs(), refs, 'Q5.2c-06/07');
    await migration.up(runner);
    assert.deepEqual(await read(), after, 'Q5.2c-10');

    const created = after.delegaciones.find((d) => d.nombre_delegacion === 'TUXTEPEC');
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [created.id_delegacion, fixtures[0].id_infraccion]);
    await assert.rejects(migration.down(runner), /nuevas delegaciones referenciadas/);
    assert.deepEqual(await read(), after);
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [fixture.id_delegacion, fixtures[0].id_infraccion]);
    await runner.query('UPDATE importacion_infracciones SET id_delegacion_default = $1 WHERE id_importacion_infracciones = $2',
      [created.id_delegacion, imp.id_importacion_infracciones]);
    await assert.rejects(migration.down(runner), /nuevas delegaciones referenciadas/);
    await runner.query('UPDATE importacion_infracciones SET id_delegacion_default = $1 WHERE id_importacion_infracciones = $2',
      [fixture.id_delegacion, imp.id_importacion_infracciones]);
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [retiro.id_delegacion, fixtures[0].id_infraccion]);
    await assert.rejects(migration.down(runner), /referencias historicas modificadas/);
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [fixture.id_delegacion, fixtures[0].id_infraccion]);
    await runner.query('UPDATE delegacion SET activo = false WHERE id_delegacion = $1', [created.id_delegacion]);
    await assert.rejects(migration.down(runner), /catalogo modificado/);
    await runner.query('UPDATE delegacion SET activo = true WHERE id_delegacion = $1', [created.id_delegacion]);
    assert.deepEqual(await read(), after, 'Q5.2c-13');

    await migration.down(runner);
    assert.deepEqual(await read(), previous, 'Q5.2c-12');
    assert.deepEqual(await readRefs(), refs);
    const [unknown] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'LEGADO DESCONOCIDO') RETURNING id_delegacion",
      [fixture.id_region]);
    const withUnknown = await read();
    await migration.up(runner);
    await assertOfficial(56);
    assert.deepEqual((await read()).delegaciones.find((row) =>
      row.id_delegacion === unknown.id_delegacion), {
      id_delegacion: unknown.id_delegacion, id_region: fixture.id_region,
      nombre_delegacion: 'LEGADO DESCONOCIDO', activo: false,
    }, 'Q5.2c-09');
    await migration.down(runner);
    assert.deepEqual(await read(), withUnknown);
    assert.deepEqual(await readRefs(), refs);
    console.log('Q5.2c: base nueva, legado, 46 activas, referencias, colisiones, atomicidad, idempotencia y reversion aprobados');
  } finally {
    await runner.rollbackTransaction();
  }
}


async function assertProductionLegacyTerritorialMigration(runner) {
  const { AddActivoToDelegacion2010000000000 } = require(
    '../dist/database/migrations/2010000000000-AddActivoToDelegacion'
  );
  const { EnableMultiregionalImportHistory2030000000000 } = require(
    '../dist/database/migrations/2030000000000-EnableMultiregionalImportHistory'
  );
  const { CATALOGO_TERRITORIAL_V1 } = require(
    '../dist/database/migrations/territorial/catalogo-territorial-v1'
  );
  const activo = new AddActivoToDelegacion2010000000000();
  const territorial = territorialMigration();
  const historial = new EnableMultiregionalImportHistory2030000000000();
  const readCatalog = async () => ({
    regiones: await runner.query('SELECT * FROM region ORDER BY id_region'),
    delegaciones: await runner.query('SELECT * FROM delegacion ORDER BY id_delegacion'),
  });
  const readOperational = async () => {
    const result = {};
    for (const [table, key] of [
      ['infracciones', 'id_infraccion'],
      ['infractor', 'id_infractor'],
      ['vehiculo', 'id_vehiculo'],
      ['importacion_infracciones', 'id_importacion_infracciones'],
      ['importacion_infraccion_error', 'id_importacion_infraccion_error'],
    ]) {
      result[table] = await runner.query(
        'SELECT to_jsonb(t)' +
          (table === 'importacion_infracciones' ? " - 'distribucion_territorial'" : '') +
          ' AS fila FROM ' + table + ' t ORDER BY ' + key,
      );
    }
    return result;
  };
  await runner.startTransaction();
  try {
    // Solo fixture sintetico, sobre el esquema real de CI; nunca datos de produccion.
    await historial.down(runner);
    await territorial.down(runner);
    await activo.down(runner);
    assert.deepEqual(await readCatalog(), { regiones: [], delegaciones: [] });
    const fixtures = await createFixture(runner);
    const [centro] = await runner.query(
      'SELECT d.id_delegacion, d.id_region FROM delegacion d JOIN infracciones i ' +
      'ON i.id_delegacion = d.id_delegacion WHERE i.id_infraccion = $1',
      [fixtures[0].id_infraccion],
    );
    await runner.query("UPDATE region SET nombre_region = 'CENTRO' WHERE id_region = $1", [centro.id_region]);
    await runner.query("UPDATE delegacion SET nombre_delegacion = 'CENTRO' WHERE id_delegacion = $1", [centro.id_delegacion]);
    const [retiro] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'EL RETIRO') RETURNING id_delegacion",
      [centro.id_region],
    );
    await runner.query('UPDATE infracciones SET id_delegacion = $1 WHERE id_infraccion = $2',
      [retiro.id_delegacion, fixtures[1].id_infraccion]);
    // Dos expedientes CENTRO y uno EL RETIRO ya existen. Completar los
    // conteos observados con folios sinteticos, manteniendo las FK reales.
    await runner.query(
      `INSERT INTO infracciones (
        id_infractor, id_delegacion, id_vehiculo, id_lugar_infraccion,
        id_tipo_procedimiento, id_estatus_infraccion, id_usuario_captura,
        folio_infraccion, fecha_infraccion, hora_infraccion
      )
      SELECT i.id_infractor, $2, i.id_vehiculo, i.id_lugar_infraccion,
        i.id_tipo_procedimiento, i.id_estatus_infraccion, i.id_usuario_captura,
        'H06-' || $3::text || '-' || n, i.fecha_infraccion, i.hora_infraccion
      FROM infracciones i CROSS JOIN generate_series(1, $4::int) n
      WHERE i.id_infraccion = $1`,
      [fixtures[0].id_infraccion, centro.id_delegacion, 'CENTRO', 29332],
    );
    await runner.query(
      `INSERT INTO infracciones (
        id_infractor, id_delegacion, id_vehiculo, id_lugar_infraccion,
        id_tipo_procedimiento, id_estatus_infraccion, id_usuario_captura,
        folio_infraccion, fecha_infraccion, hora_infraccion
      )
      SELECT i.id_infractor, $2, i.id_vehiculo, i.id_lugar_infraccion,
        i.id_tipo_procedimiento, i.id_estatus_infraccion, i.id_usuario_captura,
        'H06-RETIRO-' || n, i.fecha_infraccion, i.hora_infraccion
      FROM infracciones i CROSS JOIN generate_series(1, 74) n
      WHERE i.id_infraccion = $1`,
      [fixtures[1].id_infraccion, retiro.id_delegacion],
    );
    await runner.query(
      `INSERT INTO importacion_infracciones (
        anio, id_region, id_delegacion_default, nombre_archivo, nombre_hoja,
        estado, modo_duplicados, creado_por_usuario_id
      ) SELECT 2026, $1, CASE WHEN n <= 2 THEN $2::int ELSE NULL END,
        'H06-sintetico-' || n || '.xlsx', 'INFRACCIONES', 'IMPORTADA', 'OMITIR', $3
      FROM generate_series(1, 4) n`,
      [centro.id_region, centro.id_delegacion, fixtures[0].id_usuario],
    );
    const before = await readCatalog();
    const operational = await readOperational();
    assert.equal(operational.infracciones.length, 29409);
    assert.equal(operational.importacion_infracciones.length, 4);
    assert.deepEqual(await runner.query(
      'SELECT id_delegacion, COUNT(*)::int AS total FROM infracciones GROUP BY id_delegacion ORDER BY id_delegacion',
    ), [
      { id_delegacion: centro.id_delegacion, total: 29334 },
      { id_delegacion: retiro.id_delegacion, total: 75 },
    ]);

    await activo.up(runner);
    // Cualquier otro traslado incompatible debe continuar bloqueado.
    const [wrong] = await runner.query(
      "INSERT INTO delegacion (id_region, nombre_delegacion) VALUES ($1, 'TUXTEPEC') RETURNING id_delegacion",
      [centro.id_region],
    );
    const invalidCatalog = await readCatalog();
    await assert.rejects(territorial.up(runner), /asociacion oficial incompatible/);
    assert.deepEqual(await readCatalog(), invalidCatalog);
    assert.equal(await runner.hasTable('regularizacion_territorial_v1'), false);
    await runner.query('DELETE FROM delegacion WHERE id_delegacion = $1', [wrong.id_delegacion]);

    await territorial.up(runner);
    await historial.up(runner);
    const after = await readCatalog();
    assert.equal(after.regiones.length, 11);
    assert.equal(after.delegaciones.length, 48);
    assert.deepEqual(after.regiones.find((r) => r.id_region === centro.id_region), before.regiones[0]);
    for (const historical of before.delegaciones) {
      assert.deepEqual(after.delegaciones.find((d) => d.id_delegacion === historical.id_delegacion),
        { ...historical, activo: false });
    }
    const actual = await runner.query(
      'SELECT r.nombre_region, d.nombre_delegacion FROM delegacion d ' +
      'JOIN region r ON r.id_region = d.id_region WHERE d.activo',
    );
    assert.deepEqual(actual.map((r) => r.nombre_region + '|' + r.nombre_delegacion).sort(),
      CATALOGO_TERRITORIAL_V1.flatMap((r) => r.delegaciones.map((d) => r.nombreRegion + '|' + d)).sort());
    assert.deepEqual(await readOperational(), operational);
    assert.equal((await runner.query(
      'SELECT COUNT(*)::int AS total FROM importacion_infracciones WHERE distribucion_territorial IS NOT NULL',
    ))[0].total, 0);
    await territorial.up(runner);
    assert.deepEqual(await readCatalog(), after);
    await historial.down(runner);
    await territorial.down(runner);
    await activo.down(runner);
    assert.deepEqual(await readCatalog(), before);
    assert.deepEqual(await readOperational(), operational);
    console.log('H06: 29409 expedientes sinteticos, 4 lotes, 46 activas, 2 historicas, integridad e idempotencia/reversion PASS');
  } finally {
    await runner.rollbackTransaction();
  }
}

async function assertDatabaseBehavior(runner) {
  await runner.startTransaction();
  try {
    // Aislar Q5.2b del catalogo regularizado sin cambiar la base persistente.
    await territorialMigration().down(runner);
    const [paid, exempt, early] = await createFixture(runner);
    await assertDelegacionBehavior(runner, [paid, exempt, early]);

    const hold = `INSERT INTO retencion_vehiculo
      (id_infraccion, id_encierro, fecha_ingreso, recibido_por)
      VALUES ($1, $2, now(), 'TEST') RETURNING id_retencion_vehiculo`;
    const [ordinaryHold] = await runner.query(hold, [
      paid.id_infraccion,
      paid.id_encierro,
    ]);
    const [earlyHold] = await runner.query(hold, [
      early.id_infraccion,
      early.id_encierro,
    ]);
    await assertRejected(
      runner,
      hold,
      [paid.id_infraccion, paid.id_encierro],
      '23505',
      'uq_retencion_vehiculo_id_infraccion',
    );

    const payment = `INSERT INTO pago_infraccion
      (id_infraccion, id_usuario_registra_pago, folio_linea_captura, monto, fecha_pago)
      VALUES ($1, $2, $3, 50.00, now())
      RETURNING id_pago_infraccion, monto_infraccion, dias_piso_cobrados, monto_dias_piso`;
    const receipt = `P-${paid.folio_infraccion}`;
    const [paidRecord] = await runner.query(payment, [
      paid.id_infraccion,
      paid.id_usuario,
      receipt,
    ]);
    assert.equal(paidRecord.monto_infraccion, '0.00');
    assert.equal(paidRecord.dias_piso_cobrados, 0);
    assert.equal(paidRecord.monto_dias_piso, '0.00');
    await assertRejected(
      runner,
      payment,
      [paid.id_infraccion, paid.id_usuario, receipt],
      '23505',
      'uq_pago_infraccion_folio_linea_captura',
    );
    await assertRejected(
      runner,
      payment,
      [-1, paid.id_usuario, 'ESQUEMA-FK'],
      '23503',
    );

    const [concept] = await runner.query(
      'INSERT INTO concepto_pago (clave_concepto) VALUES ($1) RETURNING id_concepto_pago',
      [paid.folio_infraccion],
    );
    const linkConcept = `INSERT INTO pago_concepto (id_pago_infraccion, id_concepto_pago, monto, orden)
      VALUES ($1, $2, $3, $4)`;
    const conceptIds = [
      paidRecord.id_pago_infraccion,
      concept.id_concepto_pago,
    ];
    await assertRejected(
      runner,
      linkConcept,
      [...conceptIds, 0, 1],
      '23514',
      'CHK_pago_concepto_monto_positivo',
    );
    await assertRejected(
      runner,
      linkConcept,
      [...conceptIds, 50, 0],
      '23514',
      'CHK_pago_concepto_orden_positivo',
    );
    await runner.query(linkConcept, [...conceptIds, 50, 1]);
    await assertRejected(
      runner,
      linkConcept,
      [...conceptIds, 50, 2],
      '23505',
      'UQ_pago_concepto_id_pago_id_concepto',
    );

    const waiver = `INSERT INTO solventacion_sin_pago (id_infraccion, id_usuario_registra, motivo)
      VALUES ($1, $2, $3) RETURNING id_solventacion_sin_pago, fecha_solventacion`;
    const waiverIds = [exempt.id_infraccion, exempt.id_usuario];
    await assertRejected(
      runner,
      waiver,
      [...waiverIds, '   '],
      '23514',
      'chk_solventacion_sin_pago_motivo',
    );
    const [exemption] = await runner.query(waiver, [
      ...waiverIds,
      'Prueba de integridad',
    ]);
    assert(
      exemption.fecha_solventacion instanceof Date,
      'Debe aplicarse el default de solventacion',
    );
    await assertRejected(
      runner,
      waiver,
      [...waiverIds, 'Duplicado'],
      '23505',
      'uq_solventacion_sin_pago_id_infraccion',
    );

    const release = `INSERT INTO liberacion_vehiculo (
        id_infraccion, id_usuario_libera, id_pago_infraccion, id_solventacion_sin_pago,
        folio_liberacion, fecha_liberacion, liberado_por
      ) VALUES ($1, $2, $3, $4, $5, now(), 'TEST') RETURNING id_liberacion_vehiculo`;
    await assertRejected(
      runner,
      release,
      [paid.id_infraccion, paid.id_usuario, null, null, 'ESQUEMA-SIN-RESPALDO'],
      '23514',
      'chk_liberacion_respaldo_pago_o_solventacion',
    );
    await assertRejected(
      runner,
      release,
      [
        paid.id_infraccion,
        paid.id_usuario,
        paidRecord.id_pago_infraccion,
        exemption.id_solventacion_sin_pago,
        'ESQUEMA-DOBLE-RESPALDO',
      ],
      '23514',
      'chk_liberacion_respaldo_pago_o_solventacion',
    );
    const [paidRelease] = await runner.query(release, [
      paid.id_infraccion,
      paid.id_usuario,
      paidRecord.id_pago_infraccion,
      null,
      paid.folio_infraccion,
    ]);
    await runner.query(release, [
      exempt.id_infraccion,
      exempt.id_usuario,
      null,
      exemption.id_solventacion_sin_pago,
      exempt.folio_infraccion,
    ]);

    const exit = `INSERT INTO salida_vehiculo (
        id_retencion_vehiculo, id_liberacion_vehiculo, id_usuario_valida_salida,
        fecha_salida, validado_por, persona_recibe_vehiculo, estado_salida,
        modalidad_salida, folio_liberacion_presentado, placas_cotejadas,
        datos_vehiculo_cotejados, autorizacion_documental_verificada
      ) VALUES ($1, $2, $3, now(), 'TEST', 'TEST', 'ENTREGADO', $4, $5, $6, $7, $8)`;
    await assertRejected(
      runner,
      exit,
      [
        ordinaryHold.id_retencion_vehiculo,
        null,
        paid.id_usuario,
        'ORDINARIA',
        null,
        null,
        null,
        null,
      ],
      '23514',
      'CHK_salida_anticipada_respaldo',
    );
    const ordinaryExit = [
      ordinaryHold.id_retencion_vehiculo,
      paidRelease.id_liberacion_vehiculo,
      paid.id_usuario,
      'ORDINARIA',
      null,
      null,
      null,
      null,
    ];
    await runner.query(exit, ordinaryExit);
    await assertRejected(
      runner,
      exit,
      ordinaryExit,
      '23505',
      'uq_salida_vehiculo_id_retencion_vehiculo',
    );

    const earlyFields = [
      earlyHold.id_retencion_vehiculo,
      null,
      early.id_usuario,
      'ANTICIPADA',
      early.folio_infraccion,
      'TEST',
      {},
      true,
    ];
    await assertRejected(
      runner,
      exit,
      [...earlyFields.slice(0, -1), false],
      '23514',
      'CHK_salida_anticipada_respaldo',
    );
    await runner.query(exit, earlyFields);
    const [secondEarlyHold] = await runner.query(hold, [
      exempt.id_infraccion,
      exempt.id_encierro,
    ]);
    const duplicateFolio = [
      secondEarlyHold.id_retencion_vehiculo,
      null,
      early.id_usuario,
      'ANTICIPADA',
      ` ${early.folio_infraccion.toLowerCase()} `,
      'TEST',
      {},
      true,
    ];
    await assertRejected(
      runner,
      exit,
      duplicateFolio,
      '23505',
      'uq_salida_folio_liberacion_presentado',
    );

    await assertMovementAndAudit(runner, paid, paidRecord.id_pago_infraccion);
    console.log(
      'Validacion PostgreSQL de FK, unicidad, CHECK y defaults aprobada',
    );
  } finally {
    await runner.rollbackTransaction();
  }
}

async function assertMultiregionalHistory(runner) {
  const { EnableMultiregionalImportHistory2030000000000 } = require(
    '../dist/database/migrations/2030000000000-EnableMultiregionalImportHistory'
  );
  const migration = new EnableMultiregionalImportHistory2030000000000();
  await runner.startTransaction();
  try {
    const table = await runner.getTable('importacion_infracciones');
    assert.equal(table.findColumnByName('id_region').isNullable, true);
    assert.equal(table.findColumnByName('distribucion_territorial').type, 'jsonb');
    const fixtures = await createFixture(runner);
    const [record] = await runner.query(
      `INSERT INTO importacion_infracciones
        (anio, id_region, id_delegacion_default, nombre_archivo, nombre_hoja, estado,
         modo_duplicados, creado_por_usuario_id, filas_importadas)
        VALUES (2026, NULL, NULL, $1, 'INFRACCIONES', 'PREVIEW', 'OMITIR', $2, 0)
        RETURNING id_importacion_infracciones`,
      [fixtures[0].folio_infraccion + '.xlsx', fixtures[0].id_usuario],
    );
    await assert.rejects(migration.down(runner), /existe historial/);
    await runner.query(
      'DELETE FROM importacion_infracciones WHERE id_importacion_infracciones = $1',
      [record.id_importacion_infracciones],
    );
    console.log('Q5.4: lote automatico sin region ficticia y reversion protegida aprobados');
  } finally {
    await runner.rollbackTransaction();
  }
}

async function main() {
  assertDisposableDatabase();
  const dataSource = require('../dist/database/data-source').default;
  await dataSource.initialize();
  const runner = dataSource.createQueryRunner();

  try {
    await assertSchema(dataSource, runner);
    await assertMultiregionalHistory(runner);
    await assertTerritorialMigration(runner);
    await assertProductionLegacyTerritorialMigration(runner);
    await assertMovementAuditMigration(runner);
    await assertDatabaseBehavior(runner);
    await assertSchema(dataSource, runner);
  } finally {
    await runner.release();
    await dataSource.destroy();
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
