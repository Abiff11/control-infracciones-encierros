import type { UsuarioPublicoDto } from './dto/usuario-publico.dto';
import type { Usuario } from './entities/usuario.entity';

/** Proyecta exclusivamente los campos permitidos, incluso si se cargaron secretos. */
export function toUsuarioPublico(
  usuario: Pick<Usuario, 'idUsuario' | 'nombreUsuario'>,
): UsuarioPublicoDto {
  return {
    idUsuario: usuario.idUsuario,
    nombreUsuario: usuario.nombreUsuario,
  };
}
