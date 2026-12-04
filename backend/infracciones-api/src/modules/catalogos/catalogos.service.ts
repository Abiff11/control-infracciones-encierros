import { auditarEventoMinimo } from '../auditoria/huella-operativa';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, Not, ObjectLiteral, Repository } from 'typeorm';

import { CreateClaseVehiculoDto } from './dto/create-clase-vehiculo.dto';
import { CreateDelegacionDto } from './dto/create-delegacion.dto';
import { CreateEncierroDto } from './dto/create-encierro.dto';
import { CreateEstatusInfraccionDto } from './dto/create-estatus-infraccion.dto';
import { CreateLineaVehiculoDto } from './dto/create-linea-vehiculo.dto';
import { CreateMarcaVehiculoDto } from './dto/create-marca-vehiculo.dto';
import { CreateMotivoDto } from './dto/create-motivo.dto';
import { CreateOperativoDto } from './dto/create-operativo.dto';
import { CreateRegionDto } from './dto/create-region.dto';
import { CreateServicioDto } from './dto/create-servicio.dto';
import { CreateSexoDto } from './dto/create-sexo.dto';
import { CreateTipoProcedimientoDto } from './dto/create-tipo-procedimiento.dto';
import { FindDelegacionesQueryDto } from './dto/find-delegaciones-query.dto';
import { FindLineasVehiculoQueryDto } from './dto/find-lineas-vehiculo-query.dto';
import { UpdateTipoProcedimientoDto } from './dto/update-tipo-procedimiento.dto';
import { ClaseVehiculo } from './entities/clase-vehiculo.entity';
import { Delegacion } from './entities/delegacion.entity';
import { EstatusInfraccion } from './entities/estatus-infraccion.entity';
import { LineaVehiculo } from './entities/linea-vehiculo.entity';
import { MarcaVehiculo } from './entities/marca-vehiculo.entity';
import { Operativo } from './entities/operativo.entity';
import { Region } from './entities/region.entity';
import { Sexo } from './entities/sexo.entity';
import { Servicio } from './entities/servicio.entity';
import { TipoProcedimiento } from './entities/tipo-procedimiento.entity';
import { Encierro } from '../encierros/entities/encierro.entity';
import { Motivo } from '../motivos/entities/motivo.entity';
import { Rol } from '../roles/entities/rol.entity';
import {
  ensureTipoProcedimientoRuleConsistency,
  normalizeTipoProcedimientoClave,
  normalizeTipoProcedimientoNombre,
} from './utils/tipo-procedimiento-rules';

@Injectable()
export class CatalogosService {
  constructor(
    @InjectRepository(Region)
    private readonly regionesRepository: Repository<Region>,
    @InjectRepository(Delegacion)
    private readonly delegacionesRepository: Repository<Delegacion>,
    @InjectRepository(Sexo)
    private readonly sexosRepository: Repository<Sexo>,
    @InjectRepository(Servicio)
    private readonly serviciosRepository: Repository<Servicio>,
    @InjectRepository(ClaseVehiculo)
    private readonly clasesVehiculoRepository: Repository<ClaseVehiculo>,
    @InjectRepository(MarcaVehiculo)
    private readonly marcasVehiculoRepository: Repository<MarcaVehiculo>,
    @InjectRepository(LineaVehiculo)
    private readonly lineasVehiculoRepository: Repository<LineaVehiculo>,
    @InjectRepository(TipoProcedimiento)
    private readonly tiposProcedimientoRepository: Repository<TipoProcedimiento>,
    @InjectRepository(Operativo)
    private readonly operativosRepository: Repository<Operativo>,
    @InjectRepository(EstatusInfraccion)
    private readonly estatusInfraccionRepository: Repository<EstatusInfraccion>,
    @InjectRepository(Motivo)
    private readonly motivosRepository: Repository<Motivo>,
    @InjectRepository(Encierro)
    private readonly encierrosRepository: Repository<Encierro>,
    @InjectRepository(Rol)
    private readonly rolesRepository: Repository<Rol>,
  ) {}

  findRegiones(): Promise<Region[]> {
    return this.regionesRepository.find({
      order: {
        nombreRegion: 'ASC',
      },
    });
  }

  createRegion(dto: CreateRegionDto): Promise<Region> {
    throw new BadRequestException(
      'El catalogo territorial es oficial y se administra mediante migraciones: ' +
        dto.nombreRegion,
    );
  }

  findDelegaciones(query?: FindDelegacionesQueryDto): Promise<Delegacion[]> {
    return this.delegacionesRepository.find({
      where: query?.idRegion
        ? {
            region: {
              idRegion: query.idRegion,
            },
          }
        : undefined,
      relations: {
        region: true,
      },
      order: {
        nombreDelegacion: 'ASC',
      },
    });
  }

  createDelegacion(dto: CreateDelegacionDto): Promise<Delegacion> {
    throw new BadRequestException(
      'El catalogo territorial es oficial y se administra mediante migraciones: ' +
        dto.nombreDelegacion,
    );
  }

  findSexos(): Promise<Sexo[]> {
    return this.sexosRepository.find({
      order: {
        nombreSexo: 'ASC',
      },
    });
  }

  async createSexo(dto: CreateSexoDto, idUsuario: number): Promise<Sexo> {
    const nombreSexo = dto.claveSexo.trim();
    await this.throwIfExists(this.sexosRepository, { nombreSexo }, 'Sexo');

    return this.guardarCatalogo(this.sexosRepository, idUsuario, 'CATALOGO_CREADO', 
      this.sexosRepository.create({ nombreSexo }),
    );
  }

  findServicios(): Promise<Servicio[]> {
    return this.serviciosRepository.find({
      order: {
        nombreServicio: 'ASC',
      },
    });
  }

  async createServicio(dto: CreateServicioDto, idUsuario: number): Promise<Servicio> {
    const nombreServicio = dto.nombreServicio.trim();
    await this.throwIfExists(
      this.serviciosRepository,
      { nombreServicio },
      'Servicio',
    );

    return this.guardarCatalogo(this.serviciosRepository, idUsuario, 'CATALOGO_CREADO', 
      this.serviciosRepository.create({ nombreServicio }),
    );
  }

  findClasesVehiculo(): Promise<ClaseVehiculo[]> {
    return this.clasesVehiculoRepository.find({
      order: {
        nombreClaseVehiculo: 'ASC',
      },
    });
  }

  async createClaseVehiculo(dto: CreateClaseVehiculoDto, idUsuario: number): Promise<ClaseVehiculo> {
    const nombreClaseVehiculo = dto.nombreClase.trim();
    await this.throwIfExists(
      this.clasesVehiculoRepository,
      { nombreClaseVehiculo },
      'Clase vehiculo',
    );

    return this.guardarCatalogo(this.clasesVehiculoRepository, idUsuario, 'CATALOGO_CREADO', 
      this.clasesVehiculoRepository.create({ nombreClaseVehiculo }),
    );
  }

  findMarcasVehiculo(): Promise<MarcaVehiculo[]> {
    return this.marcasVehiculoRepository.find({
      order: {
        nombreMarcaVehiculo: 'ASC',
      },
    });
  }

  async createMarcaVehiculo(dto: CreateMarcaVehiculoDto, idUsuario: number): Promise<MarcaVehiculo> {
    const nombreMarcaVehiculo = dto.nombreMarca.trim();
    await this.throwIfExists(
      this.marcasVehiculoRepository,
      { nombreMarcaVehiculo },
      'Marca vehiculo',
    );

    return this.guardarCatalogo(this.marcasVehiculoRepository, idUsuario, 'CATALOGO_CREADO', 
      this.marcasVehiculoRepository.create({ nombreMarcaVehiculo }),
    );
  }

  findLineasVehiculo(
    query?: FindLineasVehiculoQueryDto,
  ): Promise<LineaVehiculo[]> {
    return this.lineasVehiculoRepository.find({
      where: query?.idMarcaVehiculo
        ? {
            marcaVehiculo: {
              idMarcaVehiculo: query.idMarcaVehiculo,
            },
          }
        : undefined,
      relations: {
        marcaVehiculo: true,
      },
      order: {
        nombreLineaVehiculo: 'ASC',
      },
    });
  }

  async createLineaVehiculo(dto: CreateLineaVehiculoDto, idUsuario: number): Promise<LineaVehiculo> {
    const marcaVehiculo = await this.findMarcaVehiculoByIdOrFail(
      dto.idMarcaVehiculo,
    );
    const nombreLineaVehiculo = dto.nombreLinea.trim();

    await this.throwIfExists(
      this.lineasVehiculoRepository,
      {
        marcaVehiculo: {
          idMarcaVehiculo: marcaVehiculo.idMarcaVehiculo,
        },
        nombreLineaVehiculo,
      },
      'Linea vehiculo',
    );

    return this.guardarCatalogo(this.lineasVehiculoRepository, idUsuario, 'CATALOGO_CREADO', 
      this.lineasVehiculoRepository.create({
        marcaVehiculo,
        nombreLineaVehiculo,
      }),
    );
  }

  findTiposProcedimiento(): Promise<TipoProcedimiento[]> {
    return this.tiposProcedimientoRepository.find({
      order: {
        activo: 'DESC',
        esTipoExpediente: 'DESC',
        nombreTipoProcedimiento: 'ASC',
      },
    });
  }

  async createTipoProcedimiento(dto: CreateTipoProcedimientoDto, idUsuario: number): Promise<TipoProcedimiento> {
    const claveTipoProcedimiento = normalizeTipoProcedimientoClave(
      dto.claveTipoProcedimiento,
    );
    const nombreTipoProcedimiento = normalizeTipoProcedimientoNombre(
      dto.nombreTipoProcedimiento,
    );

    ensureTipoProcedimientoRuleConsistency(dto);

    await this.throwIfExists(
      this.tiposProcedimientoRepository,
      { claveTipoProcedimiento },
      'Tipo procedimiento',
    );

    await this.throwIfExists(
      this.tiposProcedimientoRepository,
      { nombreTipoProcedimiento },
      'Tipo procedimiento',
    );

    return this.guardarCatalogo(this.tiposProcedimientoRepository, idUsuario, 'CATALOGO_CREADO', 
      this.tiposProcedimientoRepository.create({
        claveTipoProcedimiento,
        nombreTipoProcedimiento,
        esTipoExpediente: dto.esTipoExpediente,
        requiereFolioInfraccion: dto.requiereFolioInfraccion,
        requiereNumParteInformativo: dto.requiereNumParteInformativo,
        requiereMotivos: dto.requiereMotivos,
        permiteRetencion: dto.permiteRetencion,
        activo: dto.activo,
      }),
    );
  }

  findOperativos(): Promise<Operativo[]> {
    return this.operativosRepository.find({
      order: {
        nombreOperativo: 'ASC',
      },
    });
  }

  async createOperativo(dto: CreateOperativoDto, idUsuario: number): Promise<Operativo> {
    const nombreOperativo = dto.nombreOperativo.trim();
    await this.throwIfExists(
      this.operativosRepository,
      { nombreOperativo },
      'Operativo',
    );

    return this.guardarCatalogo(this.operativosRepository, idUsuario, 'CATALOGO_CREADO', 
      this.operativosRepository.create({ nombreOperativo }),
    );
  }

  findEstatusInfraccion(): Promise<EstatusInfraccion[]> {
    return this.estatusInfraccionRepository.find({
      order: {
        nombreEstatus: 'ASC',
      },
    });
  }

  async createEstatusInfraccion(dto: CreateEstatusInfraccionDto, idUsuario: number): Promise<EstatusInfraccion> {
    const nombreEstatus = dto.nombreEstatus.trim();
    await this.throwIfExists(
      this.estatusInfraccionRepository,
      { nombreEstatus },
      'Estatus infraccion',
    );

    return this.guardarCatalogo(this.estatusInfraccionRepository, idUsuario, 'CATALOGO_CREADO', 
      this.estatusInfraccionRepository.create({ nombreEstatus }),
    );
  }

  findMotivos(): Promise<Motivo[]> {
    return this.motivosRepository.find({
      order: {
        nombreMotivo: 'ASC',
      },
    });
  }

  async createMotivo(dto: CreateMotivoDto, idUsuario: number): Promise<Motivo> {
    const nombreMotivo = dto.claveMotivo.trim();
    const descripcionMotivo = dto.descripcionMotivo?.trim() || nombreMotivo;
    await this.throwIfExists(
      this.motivosRepository,
      { nombreMotivo },
      'Motivo',
    );

    return this.guardarCatalogo(this.motivosRepository, idUsuario, 'CATALOGO_CREADO', 
      this.motivosRepository.create({
        nombreMotivo,
        descripcionMotivo,
      }),
    );
  }

  findEncierros(): Promise<Encierro[]> {
    return this.encierrosRepository.find({
      order: {
        nombreEncierro: 'ASC',
      },
    });
  }

  async createEncierro(dto: CreateEncierroDto, idUsuario: number): Promise<Encierro> {
    const nombreEncierro = dto.nombreEncierro.trim();
    await this.throwIfExists(
      this.encierrosRepository,
      { nombreEncierro },
      'Encierro',
    );

    return this.guardarCatalogo(this.encierrosRepository, idUsuario, 'CATALOGO_CREADO', 
      this.encierrosRepository.create({ nombreEncierro }),
    );
  }

  updateRegion(idRegion: number, dto: CreateRegionDto): Promise<Region> {
    throw new BadRequestException(
      'No se permite alterar una region historica desde catalogos: ' +
        idRegion + ' - ' + dto.nombreRegion,
    );
  }

  updateDelegacion(
    idDelegacion: number,
    dto: CreateDelegacionDto,
  ): Promise<Delegacion> {
    throw new BadRequestException(
      'No se permite alterar una delegacion historica desde catalogos: ' +
        idDelegacion + ' - ' + dto.nombreDelegacion,
    );
  }

  async updateSexo(idSexo: number, dto: CreateSexoDto, idUsuario: number): Promise<Sexo> {
    const nombreSexo = dto.claveSexo.trim();
    await this.throwIfExists(
      this.sexosRepository,
      {
        idSexo: Not(idSexo),
        nombreSexo,
      },
      'Sexo',
    );

    const sexo = await this.findEntityByIdOrFail(
      this.sexosRepository,
      { idSexo },
      'Sexo',
    );

    sexo.nombreSexo = nombreSexo;
    return this.guardarCatalogo(this.sexosRepository, idUsuario, 'CATALOGO_EDITADO', sexo);
  }

  async updateServicio(idServicio: number,
    dto: CreateServicioDto, idUsuario: number): Promise<Servicio> {
    const nombreServicio = dto.nombreServicio.trim();
    await this.throwIfExists(
      this.serviciosRepository,
      {
        idServicio: Not(idServicio),
        nombreServicio,
      },
      'Servicio',
    );

    const servicio = await this.findEntityByIdOrFail(
      this.serviciosRepository,
      { idServicio },
      'Servicio',
    );

    servicio.nombreServicio = nombreServicio;
    return this.guardarCatalogo(this.serviciosRepository, idUsuario, 'CATALOGO_EDITADO', servicio);
  }

  async updateClaseVehiculo(idClaseVehiculo: number,
    dto: CreateClaseVehiculoDto, idUsuario: number): Promise<ClaseVehiculo> {
    const nombreClaseVehiculo = dto.nombreClase.trim();
    await this.throwIfExists(
      this.clasesVehiculoRepository,
      {
        idClaseVehiculo: Not(idClaseVehiculo),
        nombreClaseVehiculo,
      },
      'Clase vehiculo',
    );

    const claseVehiculo = await this.findEntityByIdOrFail(
      this.clasesVehiculoRepository,
      { idClaseVehiculo },
      'Clase vehiculo',
    );

    claseVehiculo.nombreClaseVehiculo = nombreClaseVehiculo;
    return this.guardarCatalogo(this.clasesVehiculoRepository, idUsuario, 'CATALOGO_EDITADO', claseVehiculo);
  }

  async updateMarcaVehiculo(idMarcaVehiculo: number,
    dto: CreateMarcaVehiculoDto, idUsuario: number): Promise<MarcaVehiculo> {
    const nombreMarcaVehiculo = dto.nombreMarca.trim();
    await this.throwIfExists(
      this.marcasVehiculoRepository,
      {
        idMarcaVehiculo: Not(idMarcaVehiculo),
        nombreMarcaVehiculo,
      },
      'Marca vehiculo',
    );

    const marcaVehiculo = await this.findEntityByIdOrFail(
      this.marcasVehiculoRepository,
      { idMarcaVehiculo },
      'Marca vehiculo',
    );

    marcaVehiculo.nombreMarcaVehiculo = nombreMarcaVehiculo;
    return this.guardarCatalogo(this.marcasVehiculoRepository, idUsuario, 'CATALOGO_EDITADO', marcaVehiculo);
  }

  async updateLineaVehiculo(idLineaVehiculo: number,
    dto: CreateLineaVehiculoDto, idUsuario: number): Promise<LineaVehiculo> {
    const marcaVehiculo = await this.findMarcaVehiculoByIdOrFail(
      dto.idMarcaVehiculo,
    );
    const nombreLineaVehiculo = dto.nombreLinea.trim();

    await this.throwIfExists(
      this.lineasVehiculoRepository,
      {
        idLineaVehiculo: Not(idLineaVehiculo),
        marcaVehiculo: {
          idMarcaVehiculo: marcaVehiculo.idMarcaVehiculo,
        },
        nombreLineaVehiculo,
      },
      'Linea vehiculo',
    );

    const lineaVehiculo = await this.findEntityByIdOrFail(
      this.lineasVehiculoRepository,
      { idLineaVehiculo },
      'Linea vehiculo',
    );

    lineaVehiculo.marcaVehiculo = marcaVehiculo;
    lineaVehiculo.nombreLineaVehiculo = nombreLineaVehiculo;

    return this.guardarCatalogo(this.lineasVehiculoRepository, idUsuario, 'CATALOGO_EDITADO', lineaVehiculo);
  }

  async updateTipoProcedimiento(idTipoProcedimiento: number,
    dto: UpdateTipoProcedimientoDto, idUsuario: number): Promise<TipoProcedimiento> {
    const tipoProcedimiento = await this.findEntityByIdOrFail(
      this.tiposProcedimientoRepository,
      { idTipoProcedimiento },
      'Tipo procedimiento',
    );

    const nextTipoProcedimiento = {
      esTipoExpediente:
        dto.esTipoExpediente ?? tipoProcedimiento.esTipoExpediente,
      requiereFolioInfraccion:
        dto.requiereFolioInfraccion ??
        tipoProcedimiento.requiereFolioInfraccion,
      requiereNumParteInformativo:
        dto.requiereNumParteInformativo ??
        tipoProcedimiento.requiereNumParteInformativo,
      requiereMotivos: dto.requiereMotivos ?? tipoProcedimiento.requiereMotivos,
      permiteRetencion:
        dto.permiteRetencion ?? tipoProcedimiento.permiteRetencion,
    };

    ensureTipoProcedimientoRuleConsistency(nextTipoProcedimiento);

    if (dto.nombreTipoProcedimiento !== undefined) {
      const nombreTipoProcedimiento = normalizeTipoProcedimientoNombre(
        dto.nombreTipoProcedimiento,
      );

      await this.throwIfExists(
        this.tiposProcedimientoRepository,
        {
          idTipoProcedimiento: Not(idTipoProcedimiento),
          nombreTipoProcedimiento,
        },
        'Tipo procedimiento',
      );

      tipoProcedimiento.nombreTipoProcedimiento = nombreTipoProcedimiento;
    }

    tipoProcedimiento.esTipoExpediente = nextTipoProcedimiento.esTipoExpediente;
    tipoProcedimiento.requiereFolioInfraccion =
      nextTipoProcedimiento.requiereFolioInfraccion;
    tipoProcedimiento.requiereNumParteInformativo =
      nextTipoProcedimiento.requiereNumParteInformativo;
    tipoProcedimiento.requiereMotivos = nextTipoProcedimiento.requiereMotivos;
    tipoProcedimiento.permiteRetencion = nextTipoProcedimiento.permiteRetencion;
    tipoProcedimiento.activo = dto.activo ?? tipoProcedimiento.activo;

    return this.guardarCatalogo(this.tiposProcedimientoRepository, idUsuario, 'CATALOGO_EDITADO', tipoProcedimiento);
  }

  async updateOperativo(idOperativo: number,
    dto: CreateOperativoDto, idUsuario: number): Promise<Operativo> {
    const nombreOperativo = dto.nombreOperativo.trim();
    await this.throwIfExists(
      this.operativosRepository,
      {
        idOperativo: Not(idOperativo),
        nombreOperativo,
      },
      'Operativo',
    );

    const operativo = await this.findEntityByIdOrFail(
      this.operativosRepository,
      { idOperativo },
      'Operativo',
    );

    operativo.nombreOperativo = nombreOperativo;
    return this.guardarCatalogo(this.operativosRepository, idUsuario, 'CATALOGO_EDITADO', operativo);
  }

  async updateEstatusInfraccion(idEstatusInfraccion: number,
    dto: CreateEstatusInfraccionDto, idUsuario: number): Promise<EstatusInfraccion> {
    const nombreEstatus = dto.nombreEstatus.trim();
    await this.throwIfExists(
      this.estatusInfraccionRepository,
      {
        idEstatusInfraccion: Not(idEstatusInfraccion),
        nombreEstatus,
      },
      'Estatus infraccion',
    );

    const estatusInfraccion = await this.findEntityByIdOrFail(
      this.estatusInfraccionRepository,
      { idEstatusInfraccion },
      'Estatus infraccion',
    );

    estatusInfraccion.nombreEstatus = nombreEstatus;
    return this.guardarCatalogo(this.estatusInfraccionRepository, idUsuario, 'CATALOGO_EDITADO', estatusInfraccion);
  }

  async updateMotivo(idMotivo: number, dto: CreateMotivoDto, idUsuario: number): Promise<Motivo> {
    const nombreMotivo = dto.claveMotivo.trim();
    const descripcionMotivo = dto.descripcionMotivo?.trim() || nombreMotivo;

    await this.throwIfExists(
      this.motivosRepository,
      {
        idMotivo: Not(idMotivo),
        nombreMotivo,
      },
      'Motivo',
    );

    const motivo = await this.findEntityByIdOrFail(
      this.motivosRepository,
      { idMotivo },
      'Motivo',
    );

    motivo.nombreMotivo = nombreMotivo;
    motivo.descripcionMotivo = descripcionMotivo;

    return this.guardarCatalogo(this.motivosRepository, idUsuario, 'CATALOGO_EDITADO', motivo);
  }

  async updateEncierro(idEncierro: number,
    dto: CreateEncierroDto, idUsuario: number): Promise<Encierro> {
    const nombreEncierro = dto.nombreEncierro.trim();
    await this.throwIfExists(
      this.encierrosRepository,
      {
        idEncierro: Not(idEncierro),
        nombreEncierro,
      },
      'Encierro',
    );

    const encierro = await this.findEntityByIdOrFail(
      this.encierrosRepository,
      { idEncierro },
      'Encierro',
    );

    encierro.nombreEncierro = nombreEncierro;
    return this.guardarCatalogo(this.encierrosRepository, idUsuario, 'CATALOGO_EDITADO', encierro);
  }

  findRoles(): Promise<Array<Pick<Rol, 'idRol' | 'nombreRol'>>> {
    return this.rolesRepository
      .find({
        order: {
          nombreRol: 'ASC',
        },
      })
      .then((roles) =>
        roles.map((rol) => ({
          idRol: rol.idRol,
          nombreRol: rol.nombreRol,
        })),
      );
  }

  private async guardarCatalogo<T extends ObjectLiteral>(
    repository: Repository<T>,
    idUsuario: number,
    accion: 'CATALOGO_CREADO' | 'CATALOGO_EDITADO',
    entidad: T,
  ): Promise<T> {
    return repository.manager.transaction(async (manager) => {
      const repo = manager.withRepository(repository);
      const guardado = await repo.save(entidad);
      const id = repo.getId(guardado) as unknown;
      if (typeof id !== 'number' && typeof id !== 'string') {
        throw new Error('No se pudo identificar el cambio de catálogo.');
      }
      await auditarEventoMinimo(manager, {
        idUsuario, accion, entidad: repo.metadata.tableName, entidadId: id,
      });
      return guardado;
    });
  }

  private async throwIfExists<T extends ObjectLiteral>(
    repository: Repository<T>,
    where: FindOptionsWhere<T>,
    label: string,
  ): Promise<void> {
    const existing = await repository.findOne({ where });

    if (existing) {
      throw new ConflictException(`${label} ya existe`);
    }
  }

  private async findMarcaVehiculoByIdOrFail(
    idMarcaVehiculo: number,
  ): Promise<MarcaVehiculo> {
    return this.findEntityByIdOrFail(
      this.marcasVehiculoRepository,
      { idMarcaVehiculo },
      'Marca vehiculo',
    );
  }

  private async findEntityByIdOrFail<T extends ObjectLiteral>(
    repository: Repository<T>,
    where: FindOptionsWhere<T>,
    label: string,
  ): Promise<T> {
    const entity = await repository.findOne({ where });

    if (!entity) {
      throw new NotFoundException(`${label} no encontrado`);
    }

    return entity;
  }
}
