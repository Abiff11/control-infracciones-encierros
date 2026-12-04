import { auditarEventoMinimo } from '../auditoria/huella-operativa';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import {
  Brackets,
  DataSource,
  EntityManager,
  In,
  Repository,
  SelectQueryBuilder,
} from 'typeorm';

import { EstatusInfraccion } from '../catalogos/entities/estatus-infraccion.entity';
import { type ClaseVehiculo } from '../catalogos/entities/clase-vehiculo.entity';
import { Delegacion } from '../catalogos/entities/delegacion.entity';
import { esDelegacionDeRegion } from '../catalogos/utils/catalogo-territorial';
import { type LineaVehiculo } from '../catalogos/entities/linea-vehiculo.entity';
import { LugarInfraccion } from '../catalogos/entities/lugar-infraccion.entity';
import { Operativo } from '../catalogos/entities/operativo.entity';
import { type Servicio } from '../catalogos/entities/servicio.entity';
import { TipoProcedimiento } from '../catalogos/entities/tipo-procedimiento.entity';
import {
  normalizeParteInformativoFolio,
  normalizeTipoProcedimientoClave,
} from '../catalogos/utils/tipo-procedimiento-rules';
import { normalizeDate } from '../../common/utils/normalize-date';
import { Infractor } from '../infractores/entities/infractor.entity';
import { type Sexo } from '../catalogos/entities/sexo.entity';
import { LiberacionVehiculo } from '../liberaciones/entities/liberacion-vehiculo.entity';
import { PagoInfraccion } from '../pagos/entities/pago-infraccion.entity';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { Vehiculo } from '../vehiculos/entities/vehiculo.entity';
import {
  ESTATUS_INFRACCION,
  type EstatusInfraccionNombre,
} from './constants/estatus-infraccion.constants';
import { ACCION_MOVIMIENTO } from './constants/accion-movimiento.constants';
import { CreateInfraccionCompletaDto } from './dto/create-infraccion-completa.dto';
import { FindInfraccionesQueryDto } from './dto/find-infracciones-query.dto';
import { InfraccionFlujoResponseDto } from './dto/infraccion-flujo-response.dto';
import { InfraccionMotivo } from './entities/infraccion-motivo.entity';
import { InfraccionMovimiento } from './entities/infraccion-movimiento.entity';
import { Infraccion } from './entities/infraccion.entity';
import { Motivo } from '../motivos/entities/motivo.entity';
import { Encierro } from '../encierros/entities/encierro.entity';
import { RetencionVehiculo } from '../encierros/entities/retencion-vehiculo.entity';
import { SalidaVehiculo } from '../encierros/entities/salida-vehiculo.entity';
import {
  ESTADO_OPERATIVO_VEHICULO,
  type EstadoOperativoVehiculo,
} from './constants/estado-operativo-vehiculo.constants';
import type { InfraccionDetalleResponseDto } from './dto/infraccion-detalle-response.dto';
import { resolveEstadoOperativoVehiculo } from './utils/estado-operativo.util';

interface RegistrarMovimientoParams {
  idInfraccion: number;
  idEstatusInfraccion: number;
  idUsuario: number;
  accion: string;
  observaciones?: string | null;
  fechaMovimiento?: string | Date;
}

interface ActualizarEstatusYRegistrarMovimientoParams {
  idInfraccion: number;
  nombreEstatus: EstatusInfraccionNombre;
  idUsuario: number;
  accion: string;
  observaciones?: string | null;
  fechaMovimiento?: string | Date;
}

const VEHICULO_SIN_INFRACCION_CLAVE = 'VEHICULO_SIN_INFRACCION';
const DOCUMENTO_PARTE_INFORMATIVO = 'PARTE_INFORMATIVO';
const DOCUMENTO_FOLIO_LIBERACION = 'FOLIO_LIBERACION';

function resolveVehiculoSinInfraccionFolio(
  tipoDocumentoReferencia: string,
  numeroDocumento: string,
): string {
  const numeroNormalizado = normalizeParteInformativoFolio(numeroDocumento);

  if (tipoDocumentoReferencia === DOCUMENTO_FOLIO_LIBERACION) {
    return numeroNormalizado;
  }

  return `PI-${numeroNormalizado.replace(/^(?:PI-)+/, '')}`;
}

@Injectable()
export class InfraccionesService {
  constructor(
    private readonly dataSource: DataSource,
    @InjectRepository(Infraccion)
    private readonly infraccionesRepository: Repository<Infraccion>,
    @InjectRepository(InfraccionMotivo)
    private readonly infraccionMotivosRepository: Repository<InfraccionMotivo>,
    @InjectRepository(InfraccionMovimiento)
    private readonly infraccionMovimientosRepository: Repository<InfraccionMovimiento>,
    @InjectRepository(EstatusInfraccion)
    private readonly estatusInfraccionRepository: Repository<EstatusInfraccion>,
    @InjectRepository(PagoInfraccion)
    private readonly pagosRepository: Repository<PagoInfraccion>,
    @InjectRepository(LiberacionVehiculo)
    private readonly liberacionesRepository: Repository<LiberacionVehiculo>,
    @InjectRepository(RetencionVehiculo)
    private readonly retencionesRepository: Repository<RetencionVehiculo>,
    @InjectRepository(SalidaVehiculo)
    private readonly salidasRepository: Repository<SalidaVehiculo>,
  ) {}

  async findByIdOrFail(
    idInfraccion: number,
    manager?: EntityManager,
  ): Promise<Infraccion> {
    const infraccion = await this.buildBaseInfraccionQuery(
      manager?.getRepository(Infraccion),
    )
      .where('infraccion.idInfraccion = :idInfraccion', { idInfraccion })
      .getOne();

    if (!infraccion) {
      throw new NotFoundException(`Infraccion ${idInfraccion} no encontrada`);
    }

    return infraccion;
  }

  async findByFolioOrFail(folioInfraccion: string): Promise<Infraccion> {
    const normalizedFolio = folioInfraccion.trim();

    const infraccion = await this.buildBaseInfraccionQuery()
      .where('UPPER(infraccion.folioInfraccion) = UPPER(:folioInfraccion)', {
        folioInfraccion: normalizedFolio,
      })
      .getOne();

    if (!infraccion) {
      throw new NotFoundException(
        `Infraccion con folio ${normalizedFolio} no encontrada`,
      );
    }

    return infraccion;
  }

  async findMotivosByInfraccion(
    idInfraccion: number,
  ): Promise<InfraccionMotivo[]> {
    return this.infraccionMotivosRepository.find({
      where: {
        infraccion: { idInfraccion },
      },
      relations: {
        motivo: true,
      },
    });
  }

  async findAll(query: FindInfraccionesQueryDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 10;
    const queryBuilder = this.buildBaseInfraccionQuery();

    this.applyInfraccionFilters(queryBuilder, query);

    const sortOrder = this.resolveSortOrder(query.sortOrder);
    const sortBy = this.resolveInfraccionesSortColumn(query.sortBy);

    const [data, total] = await queryBuilder
      .orderBy(sortBy, sortOrder)
      .addOrderBy('infraccion.horaInfraccion', sortOrder)
      .addOrderBy('infraccion.idInfraccion', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    const estadoOperativoMap = await this.loadEstadoOperativoMap(
      data.map((item) => item.idInfraccion),
    );
    const motivosMap = await this.loadMotivosMap(
      data.map((item) => item.idInfraccion),
    );

    return {
      data: data.map((item) => ({
        idInfraccion: item.idInfraccion,
        folioInfraccion: item.folioInfraccion,
        fechaInfraccion: item.fechaInfraccion,
        horaInfraccion: item.horaInfraccion,
        observaciones: item.observaciones,
        clavePolicia: item.clavePolicia,
        numParteInformativo: item.numParteInformativo,
        infractor: {
          nombre: item.infractor.nombre,
          apellidoPaterno: item.infractor.apellidoPaterno,
          apellidoMaterno: item.infractor.apellidoMaterno,
          licencia: item.infractor.licencia,
        },
        vehiculo: {
          placas: item.vehiculo.placas,
          estadoPlacas: item.vehiculo.estadoPlacas,
          serie: item.vehiculo.serie,
          motor: item.vehiculo.motor,
          color: item.vehiculo.color,
        },
        region: {
          idRegion: item.delegacion.region.idRegion,
          nombreRegion: item.delegacion.region.nombreRegion,
        },
        delegacion: {
          idDelegacion: item.delegacion.idDelegacion,
          nombreDelegacion: item.delegacion.nombreDelegacion,
        },
        encierro: item.encierro
          ? {
              idEncierro: item.encierro.idEncierro,
              nombreEncierro: item.encierro.nombreEncierro,
            }
          : null,
        estatusInfraccion: {
          idEstatusInfraccion: item.estatusInfraccion.idEstatusInfraccion,
          nombreEstatus: item.estatusInfraccion.nombreEstatus,
        },
        tipoProcedimiento: {
          idTipoProcedimiento: item.tipoProcedimiento.idTipoProcedimiento,
          claveTipoProcedimiento: item.tipoProcedimiento.claveTipoProcedimiento,
          nombreTipoProcedimiento:
            item.tipoProcedimiento.nombreTipoProcedimiento,
          esTipoExpediente: item.tipoProcedimiento.esTipoExpediente,
          requiereFolioInfraccion:
            item.tipoProcedimiento.requiereFolioInfraccion,
          requiereNumParteInformativo:
            item.tipoProcedimiento.requiereNumParteInformativo,
          requiereMotivos: item.tipoProcedimiento.requiereMotivos,
          permiteRetencion: item.tipoProcedimiento.permiteRetencion,
          activo: item.tipoProcedimiento.activo,
        },
        motivos: motivosMap.get(item.idInfraccion) ?? [],
        estadoOperativoCalculado:
          estadoOperativoMap.get(item.idInfraccion) ??
          resolveEstadoOperativoVehiculo({
            permiteRetencion: item.tipoProcedimiento.permiteRetencion,
            hasRetencion: false,
            hasPago: false,
            hasLiberacion: false,
            hasSalida: false,
          }),
      })),
      meta: {
        page,
        limit,
        total,
        totalPages: total === 0 ? 0 : Math.ceil(total / limit),
      },
    };
  }

  async findFlujoByInfraccion(
    folioInfraccion: string,
  ): Promise<InfraccionFlujoResponseDto> {
    const infraccion = await this.findByFolioOrFail(folioInfraccion);
    const idInfraccion = infraccion.idInfraccion;
    const [motivos, pagos, liberaciones, retenciones, movimientos] =
      await Promise.all([
        this.findMotivosByInfraccion(idInfraccion),
        this.pagosRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            usuarioRegistraPago: true,
          },
          order: {
            fechaPago: 'DESC',
          },
        }),
        this.liberacionesRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            pagoInfraccion: true,
            usuarioLibera: true,
          },
          order: {
            fechaLiberacion: 'DESC',
          },
        }),
        this.retencionesRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            encierro: true,
          },
          order: {
            fechaIngreso: 'DESC',
          },
        }),
        this.findMovimientosByInfraccion(idInfraccion),
      ]);

    const retencionIds = retenciones.map(
      (retencion) => retencion.idRetencionVehiculo,
    );
    const salidas =
      retencionIds.length === 0
        ? []
        : await this.salidasRepository.find({
            where: {
              retencionVehiculo: {
                idRetencionVehiculo: In(retencionIds),
              },
            },
            relations: {
              retencionVehiculo: true,
              liberacionVehiculo: true,
              usuarioValidaSalida: true,
            },
            order: {
              fechaSalida: 'DESC',
            },
          });

    return {
      infraccion,
      motivos,
      pagos,
      liberaciones,
      retenciones,
      salidas,
      movimientos,
    };
  }

  async findDetalleCompletoByInfraccion(
    idInfraccion: number,
  ): Promise<InfraccionDetalleResponseDto> {
    const infraccion = await this.buildBaseInfraccionQuery()
      .where('infraccion.idInfraccion = :idInfraccion', { idInfraccion })
      .getOne();

    if (!infraccion) {
      throw new NotFoundException(`Infraccion ${idInfraccion} no encontrada`);
    }

    const [motivos, pagos, liberaciones, retenciones, movimientos] =
      await Promise.all([
        this.findMotivosByInfraccion(idInfraccion),
        this.pagosRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            usuarioRegistraPago: true,
          },
          order: {
            fechaPago: 'DESC',
          },
        }),
        this.liberacionesRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            pagoInfraccion: true,
            usuarioLibera: true,
          },
          order: {
            fechaLiberacion: 'DESC',
          },
        }),
        this.retencionesRepository.find({
          where: {
            infraccion: { idInfraccion },
          },
          relations: {
            infraccion: true,
            encierro: true,
          },
          order: {
            fechaIngreso: 'DESC',
          },
        }),
        this.findMovimientosByInfraccion(idInfraccion),
      ]);

    const retencionIds = retenciones.map(
      (retencion) => retencion.idRetencionVehiculo,
    );
    const salidas =
      retencionIds.length === 0
        ? []
        : await this.salidasRepository.find({
            where: {
              retencionVehiculo: {
                idRetencionVehiculo: In(retencionIds),
              },
            },
            relations: {
              retencionVehiculo: true,
              liberacionVehiculo: true,
              usuarioValidaSalida: true,
            },
            order: {
              fechaSalida: 'DESC',
            },
          });

    const retencionPrincipal = retenciones[0] ?? null;

    return {
      infraccion: {
        idInfraccion: infraccion.idInfraccion,
        folioInfraccion: infraccion.folioInfraccion,
        fechaInfraccion: infraccion.fechaInfraccion,
        horaInfraccion: infraccion.horaInfraccion,
        observaciones: infraccion.observaciones,
        clavePolicia: infraccion.clavePolicia,
        numParteInformativo: infraccion.numParteInformativo,
      },
      estatusInfraccion: {
        idEstatusInfraccion: infraccion.estatusInfraccion.idEstatusInfraccion,
        nombreEstatus: infraccion.estatusInfraccion.nombreEstatus,
      },
      tipoProcedimiento: {
        idTipoProcedimiento: infraccion.tipoProcedimiento.idTipoProcedimiento,
        claveTipoProcedimiento:
          infraccion.tipoProcedimiento.claveTipoProcedimiento,
        nombreTipoProcedimiento:
          infraccion.tipoProcedimiento.nombreTipoProcedimiento,
        esTipoExpediente: infraccion.tipoProcedimiento.esTipoExpediente,
        requiereFolioInfraccion:
          infraccion.tipoProcedimiento.requiereFolioInfraccion,
        requiereNumParteInformativo:
          infraccion.tipoProcedimiento.requiereNumParteInformativo,
        requiereMotivos: infraccion.tipoProcedimiento.requiereMotivos,
        permiteRetencion: infraccion.tipoProcedimiento.permiteRetencion,
        activo: infraccion.tipoProcedimiento.activo,
      },
      region: {
        idRegion: infraccion.delegacion.region.idRegion,
        nombreRegion: infraccion.delegacion.region.nombreRegion,
      },
      delegacion: {
        idDelegacion: infraccion.delegacion.idDelegacion,
        nombreDelegacion: infraccion.delegacion.nombreDelegacion,
      },
      usuarioCaptura: {
        idUsuario: infraccion.usuarioCaptura.idUsuario,
        nombreUsuario: infraccion.usuarioCaptura.nombreUsuario,
      },
      infractor: {
        nombre: infraccion.infractor.nombre,
        apellidoPaterno: infraccion.infractor.apellidoPaterno,
        apellidoMaterno: infraccion.infractor.apellidoMaterno,
        licencia: infraccion.infractor.licencia,
        sexo: infraccion.infractor.sexo
          ? {
              idSexo: infraccion.infractor.sexo.idSexo,
              nombreSexo: infraccion.infractor.sexo.nombreSexo,
            }
          : null,
      },
      vehiculo: {
        placas: infraccion.vehiculo.placas,
        estadoPlacas: infraccion.vehiculo.estadoPlacas,
        serie: infraccion.vehiculo.serie,
        motor: infraccion.vehiculo.motor,
        anioModelo: infraccion.vehiculo.anioModelo,
        color: infraccion.vehiculo.color,
        sitioServicioPublico: infraccion.vehiculo.sitioServicioPublico,
        claseVehiculo: {
          idClaseVehiculo: infraccion.vehiculo.claseVehiculo.idClaseVehiculo,
          nombreClaseVehiculo:
            infraccion.vehiculo.claseVehiculo.nombreClaseVehiculo,
        },
        marcaVehiculo: {
          idMarcaVehiculo:
            infraccion.vehiculo.lineaVehiculo.marcaVehiculo.idMarcaVehiculo,
          nombreMarcaVehiculo:
            infraccion.vehiculo.lineaVehiculo.marcaVehiculo.nombreMarcaVehiculo,
        },
        lineaVehiculo: {
          idLineaVehiculo: infraccion.vehiculo.lineaVehiculo.idLineaVehiculo,
          nombreLineaVehiculo:
            infraccion.vehiculo.lineaVehiculo.nombreLineaVehiculo,
        },
        servicio: {
          idServicio: infraccion.vehiculo.servicio.idServicio,
          nombreServicio: infraccion.vehiculo.servicio.nombreServicio,
        },
      },
      lugarInfraccion: {
        idLugarInfraccion: infraccion.lugarInfraccion.idLugarInfraccion,
        nombreLugarInfraccion: infraccion.lugarInfraccion.nombreLugarInfraccion,
      },
      motivos: motivos.map((motivoInfraccion) => ({
        idMotivo: motivoInfraccion.motivo.idMotivo,
        nombreMotivo: motivoInfraccion.motivo.nombreMotivo,
        descripcionMotivo: motivoInfraccion.motivo.descripcionMotivo,
      })),
      retencionVehiculo: retencionPrincipal
        ? {
            idRetencionVehiculo: retencionPrincipal.idRetencionVehiculo,
            encierro: {
              idEncierro: retencionPrincipal.encierro.idEncierro,
              nombreEncierro: retencionPrincipal.encierro.nombreEncierro,
            },
            fechaIngreso: retencionPrincipal.fechaIngreso.toISOString(),
            recibidoPor: retencionPrincipal.recibidoPor,
            folioResguardo: retencionPrincipal.folioResguardo,
            estadoIngreso: retencionPrincipal.estadoIngreso,
            observacionesIngreso: retencionPrincipal.observacionesIngreso,
          }
        : null,
      pagos: pagos.map((pago) => ({
        idPagoInfraccion: pago.idPagoInfraccion,
        folioPago: pago.folioPago,
        monto: pago.monto,
        fechaPago: pago.fechaPago.toISOString(),
        observaciones: pago.observaciones,
      })),
      liberaciones: liberaciones.map((liberacion) => ({
        idLiberacionVehiculo: liberacion.idLiberacionVehiculo,
        folioLiberacion: liberacion.folioLiberacion,
        fechaLiberacion: liberacion.fechaLiberacion.toISOString(),
        liberadoPor: liberacion.liberadoPor,
        nombreRecibeLiberacion: liberacion.nombreRecibeLiberacion,
        observacion: liberacion.observacion,
      })),
      salidas: salidas.map((salida) => ({
        idSalidaVehiculo: salida.idSalidaVehiculo,
        fechaSalida: salida.fechaSalida.toISOString(),
        validadoPor: salida.validadoPor,
        personaRecibeVehiculo: salida.personaRecibeVehiculo,
        observacionesSalida: salida.observacionesSalida,
        estadoSalida: salida.estadoSalida,
      })),
      movimientos: movimientos.map((movimiento) => ({
        idInfraccionMovimiento: movimiento.idInfraccionMovimiento,
        fechaMovimiento: (
          movimiento.fechaMovimientoInstante ?? movimiento.fechaMovimiento
        ).toISOString(),
        fechaMovimientoInstante:
          movimiento.fechaMovimientoInstante?.toISOString() ?? null,
        fechaRegistro: movimiento.fechaRegistro?.toISOString() ?? null,
        estatus: movimiento.estatusInfraccion.nombreEstatus,
        usuario: movimiento.usuario.nombreUsuario,
        observaciones: movimiento.observaciones,
        accion: movimiento.accion,
      })),
      estadoOperativoCalculado: resolveEstadoOperativoVehiculo({
        permiteRetencion: infraccion.tipoProcedimiento.permiteRetencion,
        hasRetencion: retenciones.length > 0,
        hasPago: pagos.length > 0,
        hasLiberacion: liberaciones.length > 0,
        hasSalida: salidas.length > 0,
      }),
    };
  }

  async findMovimientosByInfraccion(
    idInfraccion: number,
  ): Promise<InfraccionMovimiento[]> {
    await this.findByIdOrFail(idInfraccion);

    const movimientos = await this.infraccionMovimientosRepository.find({
      where: {
        infraccion: { idInfraccion },
      },
      relations: {
        estatusInfraccion: true,
        usuario: true,
      },
      order: {
        fechaMovimiento: 'ASC',
      },
    });
    return movimientos.map((movimiento) => ({
      ...movimiento,
      fechaMovimiento:
        movimiento.fechaMovimientoInstante ?? movimiento.fechaMovimiento,
    }));
  }

  async getResumenPorEstatus(): Promise<
    Array<{
      idEstatusInfraccion: number;
      nombreEstatus: string;
      total: number;
    }>
  > {
    const rows = await this.infraccionesRepository
      .createQueryBuilder('infraccion')
      .innerJoin('infraccion.estatusInfraccion', 'estatusInfraccion')
      .select('estatusInfraccion.idEstatusInfraccion', 'idEstatusInfraccion')
      .addSelect('estatusInfraccion.nombreEstatus', 'nombreEstatus')
      .addSelect('COUNT(infraccion.idInfraccion)', 'total')
      .groupBy('estatusInfraccion.idEstatusInfraccion')
      .addGroupBy('estatusInfraccion.nombreEstatus')
      .orderBy('estatusInfraccion.nombreEstatus', 'ASC')
      .getRawMany<{
        idEstatusInfraccion: string;
        nombreEstatus: string;
        total: string;
      }>();

    return rows.map((row) => ({
      idEstatusInfraccion: Number(row.idEstatusInfraccion),
      nombreEstatus: row.nombreEstatus,
      total: Number(row.total),
    }));
  }

  async crearInfraccionCompleta(
    dto: CreateInfraccionCompletaDto,
    idUsuarioCaptura: number,
    idImportacion?: number,
  ): Promise<InfraccionFlujoResponseDto> {
    let finalFolioInfraccion = '';

    await this.dataSource.transaction(async (manager) => {
      const infraccionRepo = manager.getRepository(Infraccion);
      const infractorRepo = manager.getRepository(Infractor);
      const vehiculoRepo = manager.getRepository(Vehiculo);
      const lugarRepo = manager.getRepository(LugarInfraccion);
      const infraccionMotivoRepo = manager.getRepository(InfraccionMotivo);
      const movimientoRepo = manager.getRepository(InfraccionMovimiento);
      const tipoProcedimiento = await this.findTipoProcedimientoByIdOrFail(
        manager,
        dto.infraccion.idTipoProcedimiento,
      );

      if (!tipoProcedimiento.activo) {
        throw new BadRequestException(
          `El tipo de expediente ${tipoProcedimiento.nombreTipoProcedimiento} esta inactivo`,
        );
      }

      if (!tipoProcedimiento.esTipoExpediente) {
        throw new BadRequestException(
          `El tipo de procedimiento ${tipoProcedimiento.nombreTipoProcedimiento} no puede registrarse como expediente`,
        );
      }

      const encierro =
        dto.infraccion.idEncierro === null ||
        dto.infraccion.idEncierro === undefined
          ? null
          : await this.findEncierroByIdOrFail(
              manager,
              dto.infraccion.idEncierro,
            );

      if (encierro && !tipoProcedimiento.permiteRetencion) {
        throw new BadRequestException(
          `El tipo de expediente ${tipoProcedimiento.nombreTipoProcedimiento} no permite asignar encierro`,
        );
      }

      const normalizedFolioInfraccion =
        dto.infraccion.folioInfraccion?.trim() ?? '';
      const normalizedNumParteInformativo =
        dto.infraccion.numParteInformativo?.trim() ?? '';
      const tipoDocumentoReferencia =
        dto.infraccion.tipoDocumentoReferencia?.trim() ?? '';
      const esVehiculoSinInfraccion =
        normalizeTipoProcedimientoClave(
          tipoProcedimiento.claveTipoProcedimiento,
        ) === VEHICULO_SIN_INFRACCION_CLAVE;

      if (
        tipoProcedimiento.requiereFolioInfraccion &&
        normalizedFolioInfraccion.length === 0
      ) {
        throw new BadRequestException(
          'El folio de infraccion es obligatorio para el tipo seleccionado',
        );
      }

      if (
        tipoProcedimiento.requiereNumParteInformativo &&
        normalizedNumParteInformativo.length === 0
      ) {
        throw new BadRequestException(
          'El numero de parte informativo es obligatorio para el tipo seleccionado',
        );
      }

      if (
        tipoProcedimiento.requiereNumParteInformativo &&
        ![DOCUMENTO_PARTE_INFORMATIVO, DOCUMENTO_FOLIO_LIBERACION].includes(
          tipoDocumentoReferencia,
        )
      ) {
        throw new BadRequestException(
          'El tipo de documento de referencia es obligatorio para el tipo seleccionado',
        );
      }

      if (esVehiculoSinInfraccion && !encierro) {
        throw new BadRequestException(
          'El encierro es obligatorio para vehiculo sin infraccion',
        );
      }

      if (
        tipoProcedimiento.requiereMotivos &&
        dto.infraccion.motivos.length === 0
      ) {
        throw new BadRequestException(
          'Debes capturar al menos un motivo para el tipo seleccionado',
        );
      }

      finalFolioInfraccion = esVehiculoSinInfraccion
        ? resolveVehiculoSinInfraccionFolio(
            tipoDocumentoReferencia,
            normalizedNumParteInformativo.replace(/^FL-/i, ''),
          )
        : !tipoProcedimiento.requiereFolioInfraccion &&
            tipoProcedimiento.requiereNumParteInformativo
          ? `PI-${normalizeParteInformativoFolio(normalizedNumParteInformativo)}`
          : normalizedFolioInfraccion;

      if (finalFolioInfraccion.length === 0) {
        throw new BadRequestException(
          'No se pudo determinar un folio valido para la infraccion',
        );
      }

      const existingFolio = await infraccionRepo.findOneBy({
        folioInfraccion: finalFolioInfraccion,
      });

      if (existingFolio) {
        throw new ConflictException(
          'Ya existe una infraccion con el folio indicado',
        );
      }

      const estatusInfraccion = await this.findEstatusByIdOrFail(
        manager,
        dto.infraccion.idEstatusInfraccion,
      );
      const usuarioCaptura = await this.findUsuarioByIdOrFail(
        manager,
        idUsuarioCaptura,
      );
      const motivos = await this.findMotivosByIdsOrFail(
        manager,
        dto.infraccion.motivos,
      );

      const delegacion = await manager.getRepository(Delegacion).findOne({
        where: { idDelegacion: dto.infraccion.idDelegacion },
        relations: { region: true },
      });
      if (
        !delegacion?.activo ||
        !esDelegacionDeRegion(
          delegacion.region.nombreRegion,
          delegacion.nombreDelegacion,
        )
      ) {
        throw new BadRequestException(
          'La delegacion no existe, esta inactiva o no corresponde al catalogo oficial',
        );
      }

      const savedInfractor = await infractorRepo.save(
        infractorRepo.create({
          sexo: { idSexo: dto.infractor.idSexo } as Sexo,
          nombre: dto.infractor.nombre,
          apellidoPaterno: dto.infractor.apellidoPaterno,
          apellidoMaterno: dto.infractor.apellidoMaterno ?? null,
          licencia: dto.infractor.licencia ?? null,
          curp: dto.infractor.curp ?? null,
        }),
      );

      const savedVehiculo = await vehiculoRepo.save(
        vehiculoRepo.create({
          claseVehiculo: {
            idClaseVehiculo: dto.vehiculo.idClaseVehiculo,
          } as ClaseVehiculo,
          lineaVehiculo: {
            idLineaVehiculo: dto.vehiculo.idLineaVehiculo,
          } as LineaVehiculo,
          servicio: { idServicio: dto.vehiculo.idServicio } as Servicio,
          anioModelo: dto.vehiculo.anioModelo ?? null,
          sitioServicioPublico: dto.vehiculo.sitioServicioPublico ?? null,
          color: dto.vehiculo.color ?? null,
          placas: dto.vehiculo.placas ?? null,
          estadoPlacas: dto.vehiculo.estadoPlacas ?? null,
          serie: dto.vehiculo.serie ?? null,
          motor: dto.vehiculo.motor ?? null,
        }),
      );

      const operativo =
        dto.infraccion.idOperativo === null ||
        dto.infraccion.idOperativo === undefined
          ? null
          : manager.getRepository(Operativo).create({
              idOperativo: dto.infraccion.idOperativo,
            });

      const lugarNombre = this.buildLugarInfraccionNombre(dto.lugarInfraccion);
      const savedLugar =
        (await lugarRepo.findOneBy({
          nombreLugarInfraccion: lugarNombre,
        })) ??
        (await lugarRepo.save(
          lugarRepo.create({
            nombreLugarInfraccion: lugarNombre,
          }),
        ));

      const savedInfraccion = await infraccionRepo.save(
        infraccionRepo.create({
          infractor: savedInfractor,
          vehiculo: savedVehiculo,
          lugarInfraccion: savedLugar,
          delegacion,
          tipoProcedimiento,
          estatusInfraccion,
          usuarioCaptura,
          operativo,
          encierro,
          folioInfraccion: finalFolioInfraccion,
          fechaInfraccion: dto.infraccion.fechaInfraccion,
          horaInfraccion: dto.infraccion.horaInfraccion,
          observaciones: dto.infraccion.observaciones ?? null,
          clavePolicia: dto.infraccion.clavePolicia ?? null,
          numParteInformativo: normalizedNumParteInformativo || null,
        }),
      );

      await infraccionMotivoRepo.save(
        motivos.map((motivo) =>
          infraccionMotivoRepo.create({
            infraccion: savedInfraccion,
            motivo,
          }),
        ),
      );

      const capturaEn = new Date();
      const accion = idImportacion === undefined
        ? ACCION_MOVIMIENTO.INFRACCION_CAPTURADA : ACCION_MOVIMIENTO.INFRACCION_IMPORTADA;
      await movimientoRepo.save(
        movimientoRepo.create({
          infraccion: savedInfraccion,
          estatusInfraccion,
          usuario: usuarioCaptura,
          accion,
          observaciones: idImportacion === undefined ? 'Infracción capturada' : 'Infracción importada',
          fechaMovimiento: capturaEn,
          fechaMovimientoInstante: capturaEn,
        }),
      );

      await auditarEventoMinimo(manager, {
        idUsuario: idUsuarioCaptura, accion, entidad: 'infracciones',
        entidadId: savedInfraccion.idInfraccion,
        detalle: idImportacion === undefined ? undefined : { idImportacion },
      });
      return savedInfraccion.idInfraccion;
    });

    return this.findFlujoByInfraccion(finalFolioInfraccion);
  }

  async actualizarEstatusYRegistrarMovimiento(
    params: ActualizarEstatusYRegistrarMovimientoParams,
    manager?: EntityManager,
  ): Promise<InfraccionMovimiento> {
    const salidasRepository =
      manager?.getRepository(SalidaVehiculo) ?? this.salidasRepository;
    // La salida es un hecho fisico: los movimientos administrativos
    // posteriores no deben devolver el expediente a un estatus anterior.
    const hasSalida =
      params.nombreEstatus !== ESTATUS_INFRACCION.VEHICULO_ENTREGADO &&
      (await salidasRepository.exists({
        where: {
          retencionVehiculo: {
            infraccion: { idInfraccion: params.idInfraccion },
          },
        },
      }));
    const nombreEstatus = hasSalida
      ? ESTATUS_INFRACCION.VEHICULO_ENTREGADO
      : params.nombreEstatus;
    const infraccion = await this.findByIdOrFail(params.idInfraccion, manager);
    const estatusInfraccion = await this.findEstatusByNombreOrFail(
      nombreEstatus,
      manager,
    );

    const infraccionesRepository =
      manager?.getRepository(Infraccion) ?? this.infraccionesRepository;
    infraccion.estatusInfraccion = estatusInfraccion;
    await infraccionesRepository.save(infraccion);

    return this.registrarMovimiento(
      {
        idInfraccion: params.idInfraccion,
        idEstatusInfraccion: estatusInfraccion.idEstatusInfraccion,
        idUsuario: params.idUsuario,
        accion: params.accion,
        observaciones: params.observaciones,
        fechaMovimiento: params.fechaMovimiento,
      },
      manager,
    );
  }

  async registrarMovimientoManual(params: RegistrarMovimientoParams): Promise<InfraccionMovimiento> {
    return this.dataSource.transaction(async (manager) => {
      const movimiento = await this.registrarMovimiento(params, manager);
      await auditarEventoMinimo(manager, {
        idUsuario: params.idUsuario, accion: 'MOVIMIENTO_MANUAL_REGISTRADO',
        entidad: 'infracciones', entidadId: params.idInfraccion,
        detalle: { idMovimiento: movimiento.idInfraccionMovimiento },
      });
      return movimiento;
    });
  }

  async registrarMovimiento(
    params: RegistrarMovimientoParams,
    manager?: EntityManager,
  ): Promise<InfraccionMovimiento> {
    const repository =
      manager?.getRepository(InfraccionMovimiento) ??
      this.infraccionMovimientosRepository;
    const fechaMovimiento = normalizeDate(params.fechaMovimiento);
    const movimiento = repository.create({
      infraccion: { idInfraccion: params.idInfraccion } as Infraccion,
      estatusInfraccion: {
        idEstatusInfraccion: params.idEstatusInfraccion,
      } as EstatusInfraccion,
      usuario: { idUsuario: params.idUsuario } as Usuario,
      accion: params.accion,
      observaciones: params.observaciones ?? null,
      fechaMovimiento,
      fechaMovimientoInstante: fechaMovimiento,
    });

    return repository.save(movimiento);
  }

  private buildBaseInfraccionQuery(
    repository = this.infraccionesRepository,
  ): SelectQueryBuilder<Infraccion> {
    return repository
      .createQueryBuilder('infraccion')
      .leftJoinAndSelect('infraccion.infractor', 'infractor')
      .leftJoinAndSelect('infractor.sexo', 'sexo')
      .leftJoinAndSelect('infraccion.delegacion', 'delegacion')
      .leftJoinAndSelect('delegacion.region', 'region')
      .leftJoinAndSelect('infraccion.vehiculo', 'vehiculo')
      .leftJoinAndSelect('vehiculo.lineaVehiculo', 'lineaVehiculo')
      .leftJoinAndSelect('lineaVehiculo.marcaVehiculo', 'marcaVehiculo')
      .leftJoinAndSelect('vehiculo.claseVehiculo', 'claseVehiculo')
      .leftJoinAndSelect('vehiculo.servicio', 'servicio')
      .leftJoinAndSelect('infraccion.lugarInfraccion', 'lugarInfraccion')
      .leftJoinAndSelect('infraccion.tipoProcedimiento', 'tipoProcedimiento')
      .leftJoinAndSelect('infraccion.operativo', 'operativo')
      .leftJoinAndSelect('infraccion.encierro', 'encierro')
      .leftJoinAndSelect('infraccion.estatusInfraccion', 'estatusInfraccion')
      .leftJoinAndSelect('infraccion.usuarioCaptura', 'usuarioCaptura')
      .distinct(true);
  }

  private applyInfraccionFilters(
    queryBuilder: SelectQueryBuilder<Infraccion>,
    query: FindInfraccionesQueryDto,
  ): void {
    const folioInfraccion = query.folioInfraccion?.trim();
    if (folioInfraccion) {
      queryBuilder.andWhere(
        'infraccion.folioInfraccion ILIKE :folioInfraccion',
        {
          folioInfraccion: `%${folioInfraccion}%`,
        },
      );
    }

    const fechaDesde = query.fechaDesde ?? query.fechaInicio;
    if (fechaDesde) {
      queryBuilder.andWhere(
        'infraccion.fechaInfraccion >= CAST(:fechaDesde AS date)',
        {
          fechaDesde,
        },
      );
    }

    const fechaHasta = query.fechaHasta ?? query.fechaFin;
    if (fechaHasta) {
      queryBuilder.andWhere(
        'infraccion.fechaInfraccion <= CAST(:fechaHasta AS date)',
        {
          fechaHasta,
        },
      );
    }

    if (query.idEstatusInfraccion) {
      queryBuilder.andWhere(
        'estatusInfraccion.idEstatusInfraccion = :idEstatusInfraccion',
        {
          idEstatusInfraccion: query.idEstatusInfraccion,
        },
      );
    }

    if (query.idDelegacion) {
      queryBuilder.andWhere('delegacion.idDelegacion = :idDelegacion', {
        idDelegacion: query.idDelegacion,
      });
    }

    if (query.idRegion) {
      queryBuilder.andWhere('region.idRegion = :idRegion', {
        idRegion: query.idRegion,
      });
    }

    if (query.idTipoProcedimiento) {
      queryBuilder.andWhere(
        'tipoProcedimiento.idTipoProcedimiento = :idTipoProcedimiento',
        {
          idTipoProcedimiento: query.idTipoProcedimiento,
        },
      );
    }

    if (query.anio) {
      queryBuilder.andWhere(
        'EXTRACT(YEAR FROM infraccion.fechaInfraccion) = :anio',
        {
          anio: query.anio,
        },
      );
    }

    const placas = query.placas?.trim();
    if (placas) {
      queryBuilder.andWhere('vehiculo.placas ILIKE :placas', {
        placas: `%${placas}%`,
      });
    }

    const serie = query.serie?.trim();
    if (serie) {
      queryBuilder.andWhere('vehiculo.serie ILIKE :serie', {
        serie: `%${serie}%`,
      });
    }

    const motor = query.motor?.trim();
    if (motor) {
      queryBuilder.andWhere('vehiculo.motor ILIKE :motor', {
        motor: `%${motor}%`,
      });
    }

    const nombreInfractor = query.nombreInfractor?.trim();
    if (nombreInfractor) {
      queryBuilder.andWhere(
        new Brackets((qb) => {
          qb.where('infractor.nombre ILIKE :nombreInfractor', {
            nombreInfractor: `%${nombreInfractor}%`,
          })
            .orWhere('infractor.apellidoPaterno ILIKE :nombreInfractor', {
              nombreInfractor: `%${nombreInfractor}%`,
            })
            .orWhere('infractor.apellidoMaterno ILIKE :nombreInfractor', {
              nombreInfractor: `%${nombreInfractor}%`,
            });
        }),
      );
    }

    const licencia = query.licencia?.trim();
    if (licencia) {
      queryBuilder.andWhere('infractor.licencia ILIKE :licencia', {
        licencia: `%${licencia}%`,
      });
    }

    const clavePolicia = query.clavePolicia?.trim();
    if (clavePolicia) {
      queryBuilder.andWhere('infraccion.clavePolicia ILIKE :clavePolicia', {
        clavePolicia: `%${clavePolicia}%`,
      });
    }

    if (query.idMotivo) {
      queryBuilder.andWhere(
        `EXISTS (
          SELECT 1
          FROM infraccion_motivo infraccion_motivo_filtro
          WHERE infraccion_motivo_filtro.id_infraccion = infraccion.id_infraccion
            AND infraccion_motivo_filtro.id_motivo = :idMotivo
        )`,
        {
          idMotivo: query.idMotivo,
        },
      );
    }

    if (query.idEncierro) {
      queryBuilder.andWhere(
        `EXISTS (
          SELECT 1
          FROM retencion_vehiculo retencion_filtro
          WHERE retencion_filtro.id_infraccion = infraccion.id_infraccion
            AND retencion_filtro.id_encierro = :idEncierro
        )`,
        {
          idEncierro: query.idEncierro,
        },
      );
    }

    if (query.estadoOperativo) {
      this.applyEstadoOperativoFilter(queryBuilder, query.estadoOperativo);
    }
  }

  private applyEstadoOperativoFilter(
    queryBuilder: SelectQueryBuilder<Infraccion>,
    estadoOperativo: string,
  ): void {
    const delivered = `EXISTS (
      SELECT 1
      FROM salida_vehiculo salida_filtro
      INNER JOIN retencion_vehiculo retencion_salida_filtro
        ON retencion_salida_filtro.id_retencion_vehiculo = salida_filtro.id_retencion_vehiculo
      WHERE retencion_salida_filtro.id_infraccion = infraccion.id_infraccion
    )`;
    const liberado = `EXISTS (
      SELECT 1
      FROM liberacion_vehiculo liberacion_filtro
      WHERE liberacion_filtro.id_infraccion = infraccion.id_infraccion
    )`;
    const pagado = `EXISTS (
      SELECT 1
      FROM pago_infraccion pago_filtro
      WHERE pago_filtro.id_infraccion = infraccion.id_infraccion
    )`;
    const retenido = `EXISTS (
      SELECT 1
      FROM retencion_vehiculo retencion_filtro
      WHERE retencion_filtro.id_infraccion = infraccion.id_infraccion
    )`;

    switch (estadoOperativo) {
      case ESTADO_OPERATIVO_VEHICULO.VEHICULO_ENTREGADO:
        queryBuilder.andWhere(delivered);
        return;
      case ESTADO_OPERATIVO_VEHICULO.PAGADA_SIN_RETENCION:
        queryBuilder
          .andWhere('tipoProcedimiento.permiteRetencion = false')
          .andWhere(pagado)
          .andWhere(`NOT ${delivered}`);
        return;
      case ESTADO_OPERATIVO_VEHICULO.LIBERADO_PENDIENTE_SALIDA:
        queryBuilder.andWhere(liberado).andWhere(`NOT ${delivered}`);
        return;
      case ESTADO_OPERATIVO_VEHICULO.PAGADO_PENDIENTE_LIBERACION:
        queryBuilder
          .andWhere(pagado)
          .andWhere(`NOT ${liberado}`)
          .andWhere(`NOT ${delivered}`);
        return;
      case ESTADO_OPERATIVO_VEHICULO.EN_ENCIERRO_SIN_PAGO:
        queryBuilder
          .andWhere('tipoProcedimiento.permiteRetencion = true')
          .andWhere(retenido)
          .andWhere(`NOT ${pagado}`)
          .andWhere(`NOT ${liberado}`)
          .andWhere(`NOT ${delivered}`);
        return;
      case ESTADO_OPERATIVO_VEHICULO.SIN_RETENCION:
        queryBuilder.andWhere(
          `(tipoProcedimiento.permiteRetencion = true AND NOT ${retenido}) OR (tipoProcedimiento.permiteRetencion = false AND NOT ${pagado})`,
        );
        return;
      default:
        return;
    }
  }

  private resolveInfraccionesSortColumn(sortBy?: string): string {
    switch (sortBy?.trim()) {
      case 'folioInfraccion':
        return 'infraccion.folioInfraccion';
      case 'fechaInfraccion':
        return 'infraccion.fechaInfraccion';
      case 'horaInfraccion':
        return 'infraccion.horaInfraccion';
      case 'placas':
        return 'vehiculo.placas';
      case 'serie':
        return 'vehiculo.serie';
      case 'motor':
        return 'vehiculo.motor';
      case 'licencia':
        return 'infractor.licencia';
      case 'clavePolicia':
        return 'infraccion.clavePolicia';
      case 'idRegion':
        return 'region.idRegion';
      case 'idDelegacion':
        return 'delegacion.idDelegacion';
      case 'estadoOperativo':
        return `CASE
          WHEN EXISTS (
            SELECT 1
            FROM salida_vehiculo salida_sort
            INNER JOIN retencion_vehiculo retencion_sort
              ON retencion_sort.id_retencion_vehiculo = salida_sort.id_retencion_vehiculo
            WHERE retencion_sort.id_infraccion = infraccion.id_infraccion
          ) THEN 5
          WHEN tipoProcedimiento.permiteRetencion = false AND EXISTS (
            SELECT 1
            FROM pago_infraccion pago_sort
            WHERE pago_sort.id_infraccion = infraccion.id_infraccion
          ) THEN 2
          WHEN EXISTS (
            SELECT 1
            FROM liberacion_vehiculo liberacion_sort
            WHERE liberacion_sort.id_infraccion = infraccion.id_infraccion
          ) THEN 5
          WHEN EXISTS (
            SELECT 1
            FROM pago_infraccion pago_sort
            WHERE pago_sort.id_infraccion = infraccion.id_infraccion
          ) THEN 4
          WHEN EXISTS (
            SELECT 1
            FROM retencion_vehiculo retencion_sort
            WHERE retencion_sort.id_infraccion = infraccion.id_infraccion
          ) THEN 3
          ELSE 1
        END`;
      default:
        return 'infraccion.fechaInfraccion';
    }
  }

  private resolveSortOrder(sortOrder?: string): 'ASC' | 'DESC' {
    return sortOrder?.toUpperCase() === 'ASC' ? 'ASC' : 'DESC';
  }

  private async findEstatusByNombreOrFail(
    nombreEstatus: EstatusInfraccionNombre,
    manager?: EntityManager,
  ): Promise<EstatusInfraccion> {
    const repository =
      manager?.getRepository(EstatusInfraccion) ??
      this.estatusInfraccionRepository;
    const estatusInfraccion = await repository.findOne({
      where: { nombreEstatus },
    });

    if (!estatusInfraccion) {
      throw new NotFoundException(`Estatus ${nombreEstatus} no encontrado`);
    }

    return estatusInfraccion;
  }

  private async findEstatusByIdOrFail(
    manager: EntityManager,
    idEstatusInfraccion: number,
  ): Promise<EstatusInfraccion> {
    const estatusInfraccion = await manager
      .getRepository(EstatusInfraccion)
      .findOneBy({
        idEstatusInfraccion,
      });

    if (!estatusInfraccion) {
      throw new NotFoundException(
        `Estatus ${idEstatusInfraccion} no encontrado`,
      );
    }

    return estatusInfraccion;
  }

  private async findUsuarioByIdOrFail(
    manager: EntityManager,
    idUsuario: number,
  ): Promise<Usuario> {
    const usuario = await manager.getRepository(Usuario).findOneBy({
      idUsuario,
    });

    if (!usuario) {
      throw new NotFoundException(`Usuario ${idUsuario} no encontrado`);
    }

    return usuario;
  }

  private async findEncierroByIdOrFail(
    manager: EntityManager,
    idEncierro: number,
  ): Promise<Encierro> {
    const encierro = await manager.getRepository(Encierro).findOneBy({
      idEncierro,
    });

    if (!encierro) {
      throw new NotFoundException(`Encierro ${idEncierro} no encontrado`);
    }

    return encierro;
  }

  private async findTipoProcedimientoByIdOrFail(
    manager: EntityManager,
    idTipoProcedimiento: number,
  ): Promise<TipoProcedimiento> {
    const tipoProcedimiento = await manager
      .getRepository(TipoProcedimiento)
      .findOneBy({
        idTipoProcedimiento,
      });

    if (!tipoProcedimiento) {
      throw new NotFoundException(
        `Tipo de procedimiento ${idTipoProcedimiento} no encontrado`,
      );
    }

    return tipoProcedimiento;
  }

  private async findMotivosByIdsOrFail(
    manager: EntityManager,
    motivosIds: number[],
  ): Promise<Motivo[]> {
    const motivos = await manager.getRepository(Motivo).find({
      where: {
        idMotivo: In(motivosIds),
      },
    });

    if (motivos.length !== motivosIds.length) {
      const foundIds = new Set(motivos.map((motivo) => motivo.idMotivo));
      const missingIds = motivosIds.filter(
        (motivoId) => !foundIds.has(motivoId),
      );
      throw new NotFoundException(
        `Motivos no encontrados: ${missingIds.join(', ')}`,
      );
    }

    return motivos;
  }

  private async loadEstadoOperativoMap(
    idInfracciones: number[],
  ): Promise<Map<number, EstadoOperativoVehiculo>> {
    const result = new Map<number, EstadoOperativoVehiculo>();

    if (idInfracciones.length === 0) {
      return result;
    }

    const [retenciones, pagos, liberaciones, salidas, tipos] =
      await Promise.all([
        this.retencionesRepository.find({
          where: {
            infraccion: {
              idInfraccion: In(idInfracciones),
            },
          },
          relations: {
            infraccion: true,
          },
          order: {
            fechaIngreso: 'DESC',
          },
        }),
        this.pagosRepository.find({
          where: {
            infraccion: {
              idInfraccion: In(idInfracciones),
            },
          },
          relations: {
            infraccion: true,
          },
          order: {
            fechaPago: 'DESC',
          },
        }),
        this.liberacionesRepository.find({
          where: {
            infraccion: {
              idInfraccion: In(idInfracciones),
            },
          },
          relations: {
            infraccion: true,
          },
          order: {
            fechaLiberacion: 'DESC',
          },
        }),
        this.salidasRepository.find({
          where: {
            retencionVehiculo: {
              infraccion: {
                idInfraccion: In(idInfracciones),
              },
            },
          },
          relations: {
            retencionVehiculo: {
              infraccion: true,
            },
          },
          order: {
            fechaSalida: 'DESC',
          },
        }),
        this.infraccionesRepository.find({
          where: {
            idInfraccion: In(idInfracciones),
          },
          relations: {
            tipoProcedimiento: true,
          },
        }),
      ]);

    const hasRetencion = new Set<number>();
    const hasPago = new Set<number>();
    const hasLiberacion = new Set<number>();
    const hasSalida = new Set<number>();
    const permiteRetencionMap = new Map<number, boolean>();

    for (const retencion of retenciones) {
      hasRetencion.add(retencion.infraccion.idInfraccion);
    }

    for (const pago of pagos) {
      hasPago.add(pago.infraccion.idInfraccion);
    }

    for (const liberacion of liberaciones) {
      hasLiberacion.add(liberacion.infraccion.idInfraccion);
    }

    for (const salida of salidas) {
      hasSalida.add(salida.retencionVehiculo.infraccion.idInfraccion);
    }

    for (const infraccion of tipos) {
      permiteRetencionMap.set(
        infraccion.idInfraccion,
        infraccion.tipoProcedimiento.permiteRetencion,
      );
    }

    for (const idInfraccion of idInfracciones) {
      result.set(
        idInfraccion,
        resolveEstadoOperativoVehiculo({
          permiteRetencion: permiteRetencionMap.get(idInfraccion) ?? true,
          hasRetencion: hasRetencion.has(idInfraccion),
          hasPago: hasPago.has(idInfraccion),
          hasLiberacion: hasLiberacion.has(idInfraccion),
          hasSalida: hasSalida.has(idInfraccion),
        }),
      );
    }

    return result;
  }

  private async loadMotivosMap(idInfracciones: number[]): Promise<
    Map<
      number,
      Array<{
        idMotivo: number;
        nombreMotivo: string;
        descripcionMotivo: string;
      }>
    >
  > {
    const result = new Map<
      number,
      Array<{
        idMotivo: number;
        nombreMotivo: string;
        descripcionMotivo: string;
      }>
    >();

    if (idInfracciones.length === 0) {
      return result;
    }

    const rows = await this.infraccionMotivosRepository.find({
      where: {
        infraccion: {
          idInfraccion: In(idInfracciones),
        },
      },
      relations: {
        infraccion: true,
        motivo: true,
      },
      order: {
        idInfraccionMotivo: 'ASC',
      },
    });

    for (const row of rows) {
      const items = result.get(row.infraccion.idInfraccion) ?? [];
      items.push({
        idMotivo: row.motivo.idMotivo,
        nombreMotivo: row.motivo.nombreMotivo,
        descripcionMotivo: row.motivo.descripcionMotivo,
      });
      result.set(row.infraccion.idInfraccion, items);
    }

    return result;
  }

  private buildLugarInfraccionNombre(dto: {
    municipio: string;
    colonia?: string | null;
    calle?: string | null;
    numero?: string | null;
  }): string {
    return [dto.municipio, dto.colonia, dto.calle, dto.numero]
      .map((value) => value?.trim())
      .filter((value): value is string => Boolean(value))
      .join(', ');
  }
}
