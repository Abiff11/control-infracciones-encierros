import { Transform, Type } from 'class-transformer';
import { IsBoolean, IsInt, IsOptional, Min } from 'class-validator';

export class PreviewInfraccionesExcelDto {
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

  @IsOptional()
  @Transform(({ value }) => {
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    return value as unknown;
  })
  @IsBoolean()
  crearCatalogosFaltantes = false;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === true || value === 'true' || value === '1') return true;
    if (value === false || value === 'false' || value === '0') return false;
    return value as unknown;
  })
  @IsBoolean()
  crearDelegacionesFaltantes = false;
}
