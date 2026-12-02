import { Transform, Type } from 'class-transformer';
import {
  IsBoolean,
  IsEnum,
  IsInt,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

import { ImportacionInfraccionesModoDuplicados } from '../entities/importacion-infracciones.entity';

export class ConfirmarInfraccionesExcelDto {
  @Type(() => Number)
  @IsInt()
  @Min(1900)
  anio!: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idRegion?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  idDelegacionDefault?: number;

  @IsEnum(ImportacionInfraccionesModoDuplicados)
  @IsString()
  modoDuplicados!: ImportacionInfraccionesModoDuplicados;

  @Transform(({ value }) => {
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    return value as unknown;
  })
  @IsBoolean()
  crearCatalogosFaltantes = false;

  @Transform(({ value }) => {
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    return value as unknown;
  })
  @IsBoolean()
  crearDelegacionesFaltantes = false;

  @IsOptional()
  @IsString()
  observaciones?: string;
}
