import { CurrentUser } from '../auth/decorators/current-user.decorator';
import { LoginResponseUsuarioDto } from '../auth/dto/login-response.dto';
import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';

import { WRITE_ROLES } from '../auth/constants/roles.constants';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RoleAuthGuard } from '../auth/guards/role-auth.guard';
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
import { CatalogosService } from './catalogos.service';

@ApiTags('catalogos')
@Controller('catalogos')
export class CatalogosController {
  constructor(private readonly catalogosService: CatalogosService) {}

  @Get('regiones')
  @ApiOperation({ summary: 'Listar regiones' })
  findRegiones() {
    return this.catalogosService.findRegiones();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('regiones')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear region' })
  createRegion(@Body() dto: CreateRegionDto) {
    return this.catalogosService.createRegion(dto);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('regiones/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar region' })
  updateRegion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateRegionDto,
  ) {
    return this.catalogosService.updateRegion(id, dto);
  }

  @Get('delegaciones')
  @ApiOperation({ summary: 'Listar delegaciones' })
  findDelegaciones(@Query() query: FindDelegacionesQueryDto) {
    return this.catalogosService.findDelegaciones(query);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('delegaciones')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear delegacion' })
  createDelegacion(@Body() dto: CreateDelegacionDto) {
    return this.catalogosService.createDelegacion(dto);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('delegaciones/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar delegacion' })
  updateDelegacion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateDelegacionDto,
  ) {
    return this.catalogosService.updateDelegacion(id, dto);
  }

  @Get('sexos')
  @ApiOperation({ summary: 'Listar sexos' })
  findSexos() {
    return this.catalogosService.findSexos();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('sexos')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear sexo' })
  createSexo(@Body() dto: CreateSexoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createSexo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('sexos/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar sexo' })
  updateSexo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateSexoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateSexo(id, dto, currentUser.idUsuario);
  }

  @Get('servicios')
  @ApiOperation({ summary: 'Listar servicios' })
  findServicios() {
    return this.catalogosService.findServicios();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('servicios')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear servicio' })
  createServicio(@Body() dto: CreateServicioDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createServicio(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('servicios/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar servicio' })
  updateServicio(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateServicioDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateServicio(id, dto, currentUser.idUsuario);
  }

  @Get('clases-vehiculo')
  @ApiOperation({ summary: 'Listar clases de vehiculo' })
  findClasesVehiculo() {
    return this.catalogosService.findClasesVehiculo();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('clases-vehiculo')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear clase de vehiculo' })
  createClaseVehiculo(@Body() dto: CreateClaseVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createClaseVehiculo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('clases-vehiculo/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar clase de vehiculo' })
  updateClaseVehiculo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateClaseVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateClaseVehiculo(id, dto, currentUser.idUsuario);
  }

  @Get('marcas-vehiculo')
  @ApiOperation({ summary: 'Listar marcas de vehiculo' })
  findMarcasVehiculo() {
    return this.catalogosService.findMarcasVehiculo();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('marcas-vehiculo')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear marca de vehiculo' })
  createMarcaVehiculo(@Body() dto: CreateMarcaVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createMarcaVehiculo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('marcas-vehiculo/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar marca de vehiculo' })
  updateMarcaVehiculo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateMarcaVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateMarcaVehiculo(id, dto, currentUser.idUsuario);
  }

  @Get('lineas-vehiculo')
  @ApiOperation({ summary: 'Listar lineas de vehiculo' })
  findLineasVehiculo(@Query() query: FindLineasVehiculoQueryDto) {
    return this.catalogosService.findLineasVehiculo(query);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('lineas-vehiculo')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear linea de vehiculo' })
  createLineaVehiculo(@Body() dto: CreateLineaVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createLineaVehiculo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('lineas-vehiculo/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar linea de vehiculo' })
  updateLineaVehiculo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateLineaVehiculoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateLineaVehiculo(id, dto, currentUser.idUsuario);
  }

  @Get('tipos-procedimiento')
  @ApiOperation({ summary: 'Listar tipos de procedimiento' })
  findTiposProcedimiento() {
    return this.catalogosService.findTiposProcedimiento();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('tipos-procedimiento')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear tipo de procedimiento' })
  createTipoProcedimiento(@Body() dto: CreateTipoProcedimientoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createTipoProcedimiento(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('tipos-procedimiento/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar tipo de procedimiento' })
  updateTipoProcedimiento(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: UpdateTipoProcedimientoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateTipoProcedimiento(id, dto, currentUser.idUsuario);
  }

  @Get('operativos')
  @ApiOperation({ summary: 'Listar operativos' })
  findOperativos() {
    return this.catalogosService.findOperativos();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('operativos')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear operativo' })
  createOperativo(@Body() dto: CreateOperativoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createOperativo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('operativos/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar operativo' })
  updateOperativo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateOperativoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateOperativo(id, dto, currentUser.idUsuario);
  }

  @Get('estatus-infraccion')
  @ApiOperation({ summary: 'Listar estatus de infraccion' })
  findEstatusInfraccion() {
    return this.catalogosService.findEstatusInfraccion();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('estatus-infraccion')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear estatus de infraccion' })
  createEstatusInfraccion(@Body() dto: CreateEstatusInfraccionDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createEstatusInfraccion(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('estatus-infraccion/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar estatus de infraccion' })
  updateEstatusInfraccion(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateEstatusInfraccionDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateEstatusInfraccion(id, dto, currentUser.idUsuario);
  }

  @Get('motivos')
  @ApiOperation({ summary: 'Listar motivos' })
  findMotivos() {
    return this.catalogosService.findMotivos();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('motivos')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear motivo' })
  createMotivo(@Body() dto: CreateMotivoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createMotivo(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('motivos/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar motivo' })
  updateMotivo(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateMotivoDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateMotivo(id, dto, currentUser.idUsuario);
  }

  @Get('encierros')
  @ApiOperation({ summary: 'Listar encierros' })
  findEncierros() {
    return this.catalogosService.findEncierros();
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Post('encierros')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Crear encierro' })
  createEncierro(@Body() dto: CreateEncierroDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.createEncierro(dto, currentUser.idUsuario);
  }

  @UseGuards(JwtAuthGuard, RoleAuthGuard)
  @Roles(...WRITE_ROLES)
  @Patch('encierros/:id')
  @ApiBearerAuth('JWT-auth')
  @ApiOperation({ summary: 'Actualizar encierro' })
  updateEncierro(
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: CreateEncierroDto,
    @CurrentUser() currentUser: LoginResponseUsuarioDto,
  ) {
    return this.catalogosService.updateEncierro(id, dto, currentUser.idUsuario);
  }

  @Get('roles')
  @ApiOperation({ summary: 'Listar roles' })
  findRoles() {
    return this.catalogosService.findRoles();
  }
}
