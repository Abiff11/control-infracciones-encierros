import 'dotenv/config';

import dataSource from '../data-source';
import { Encierro } from '../../modules/encierros/entities/encierro.entity';

const NOMBRE_ENCIERRO_PRUEBA = 'PATIO DE PRUEBA - ROL INFRACCIONES';

async function seedTestEncierro(): Promise<void> {
  await dataSource.initialize();

  try {
    const encierrosRepository = dataSource.getRepository(Encierro);
    const existente = await encierrosRepository.findOneBy({
      nombreEncierro: NOMBRE_ENCIERRO_PRUEBA,
    });

    if (existente) {
      console.log(`Encierro de prueba existente (id ${existente.idEncierro}).`);
      return;
    }

    const encierro = await encierrosRepository.save(
      encierrosRepository.create({
        nombreEncierro: NOMBRE_ENCIERRO_PRUEBA,
      }),
    );

    console.log(
      `Encierro de prueba creado (id ${encierro.idEncierro}): ${encierro.nombreEncierro}`,
    );
  } finally {
    if (dataSource.isInitialized) {
      await dataSource.destroy();
    }
  }
}

seedTestEncierro().catch((error: unknown) => {
  console.error('Error creando el encierro de prueba:', error);
  process.exitCode = 1;
});

