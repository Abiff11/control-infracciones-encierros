import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';

import { Usuario } from '../usuarios/entities/usuario.entity';
import { ImportacionInfracciones } from './entities/importacion-infracciones.entity';
import { ImportacionesService } from './importaciones.service';

describe('Importaciones public creator response', () => {
  it.each(['list', 'detail'] as const)(
    'returns only public creator fields in %s without mutating the entity',
    async (operation) => {
      const creator = Object.assign(new Usuario(), {
        idUsuario: 7,
        nombreUsuario: 'Test creator',
        email: 'creator@example.invalid',
        passwordHash: 'synthetic-password-hash',
        refreshTokenHash: 'synthetic-refresh-hash',
        authSessionVersion: 3,
        failedLoginAttempts: 1,
        activo: true,
        futurePrivateField: 'synthetic-private-value',
      });
      const entity = Object.assign(new ImportacionInfracciones(), {
        idImportacionInfracciones: 5,
        nombreArchivo: 'test.xlsx',
        creadoPorUsuario: creator,
        errores: [],
      });
      const module = await Test.createTestingModule({
        providers: [ImportacionesService],
      })
        .useMocker((token) =>
          token === getRepositoryToken(ImportacionInfracciones)
            ? {
                find: jest.fn().mockResolvedValue([entity]),
                findOne: jest.fn().mockResolvedValue(entity),
              }
            : {},
        )
        .compile();

      try {
        const service = module.get(ImportacionesService);
        const response =
          operation === 'list'
            ? (await service.findAll({}))[0]
            : (await service.findByIdOrFail(5)).importacion;

        expect(response.nombreArchivo).toBe('test.xlsx');
        expect(response.creadoPorUsuario).toEqual({
          idUsuario: 7,
          nombreUsuario: 'Test creator',
          email: 'creator@example.invalid',
        });
        expect(JSON.stringify(response)).not.toContain('synthetic-');
        expect(entity.creadoPorUsuario).toBe(creator);
        expect(creator.passwordHash).toBe('synthetic-password-hash');
      } finally {
        await module.close();
      }
    },
  );
});
