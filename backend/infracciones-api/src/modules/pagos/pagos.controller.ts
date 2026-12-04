import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { InfraccionWriteLock } from '../../common/concurrency/infraccion-write-lock.interceptor';
import { PAYMENT_ROLES, READ_ROLES } from '../auth/constants/roles.constants';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { LoginResponseUsuarioDto } from '../auth/dto/login-response.dto';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RoleAuthGuard } from '../auth/guards/role-auth.guard';
import { FindConceptosPagoQueryDto } from './dto/find-conceptos-pago-query.dto';
import { RegistrarNoAplicaPagoDto } from './dto/registrar-no-aplica-pago.dto';
import { RegistrarPagoDto } from './dto/registrar-pago.dto';
import {
  toPagoPublico,
  toSolventacionPublica,
} from '../infracciones/infracciones-response.mapper';
import { PagosService } from './pagos.service';

@ApiTags('pagos')
@ApiBearerAuth('JWT-auth')
@UseGuards(JwtAuthGuard, RoleAuthGuard)
@Roles(...READ_ROLES)
@Controller('pagos')
export class PagosController {
  constructor(private readonly pagosService: PagosService) {}

  @Get('conceptos')
  @ApiOperation({ summary: 'Buscar claves de concepto registradas' })
  findConceptos(@Query() query: FindConceptosPagoQueryDto) {
    return this.pagosService.findConceptos(query.q, query.limit);
  }

  @Get('no-aplica/infraccion/:idInfraccion')
  @ApiOperation({ summary: 'Obtener solventacion sin pago por infraccion' })
  async findNoAplicaByInfraccion(
    @Param('idInfraccion', ParseIntPipe) idInfraccion: number,
  ) {
    const solventacion =
      await this.pagosService.findNoAplicaByInfraccion(idInfraccion);
    return solventacion === null ? null : toSolventacionPublica(solventacion);
  }

  @Get('infraccion/:idInfraccion')
  @ApiOperation({ summary: 'Listar pagos por infracción' })
  async findByInfraccion(@Param('idInfraccion', ParseIntPipe) idInfraccion: number) {
    const pagos = await this.pagosService.findByInfraccion(idInfraccion);
    return pagos.map(toPagoPublico);
  }

  @Get(':idPagoInfraccion')
  @ApiOperation({ summary: 'Obtener pago por id' })
  async findById(@Param('idPagoInfraccion', ParseIntPipe) idPagoInfraccion: number) {
    return toPagoPublico(
      await this.pagosService.findByIdOrFail(idPagoInfraccion),
    );
  }

  @Roles(...PAYMENT_ROLES)
  @Post('no-aplica')
  @InfraccionWriteLock('body.idInfraccion')
  @ApiOperation({ summary: 'Solventar infraccion cuando no aplica pago' })
  async registrarNoAplicaPago(
    @Body() dto: RegistrarNoAplicaPagoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return toSolventacionPublica(
      await this.pagosService.registrarNoAplicaPago({
        ...dto,
        idUsuarioRegistra: currentUser.idUsuario,
      }),
    );
  }

  @Roles(...PAYMENT_ROLES)
  @Post()
  @InfraccionWriteLock('body.idInfraccion')
  @ApiOperation({ summary: 'Registrar pago por línea de captura' })
  async registrarPago(
    @Body() registrarPagoDto: RegistrarPagoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return toPagoPublico(
      await this.pagosService.registrarPago({
        ...registrarPagoDto,
        idUsuarioRegistraPago: currentUser.idUsuario,
      }),
    );
  }
}
