/**
 * Identidad operativa del responsable de una accion.
 * No sustituye los contratos de autenticacion ni administracion de usuarios.
 */
export interface UsuarioPublicoDto {
  idUsuario: number;
  nombreUsuario: string;
}
