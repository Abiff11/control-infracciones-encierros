import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  confirmarImportacionInfracciones,
  getImportacionInfraccionesDetalle,
  getImportacionesInfracciones,
  previewImportacionInfracciones,
} from "../../services/api/importaciones.api";
import {
  ImportacionInfraccionesEstado,
  ImportacionInfraccionesModoDuplicados,
  type ImportacionDetalleResponse,
  type ImportacionPreviewResponse,
} from "../../types/importaciones.types";
import ImportacionesPage from "./ImportacionesPage";

vi.mock("../../services/api/importaciones.api", () => ({
  confirmarImportacionInfracciones: vi.fn(),
  getImportacionInfraccionesDetalle: vi.fn(),
  getImportacionesInfracciones: vi.fn(),
  previewImportacionInfracciones: vi.fn(),
}));

function lote(id: number, nombreArchivo: string, territorial: boolean): ImportacionDetalleResponse {
  return {
    importacion: {
      idImportacionInfracciones: id,
      anio: 2025,
      nombreArchivo,
      nombreHoja: "INFRACCIONES",
      totalFilas: 1,
      filasValidas: 1,
      filasImportadas: 1,
      filasConError: 0,
      filasOmitidas: 0,
      estado: ImportacionInfraccionesEstado.IMPORTADA,
      modoDuplicados: ImportacionInfraccionesModoDuplicados.OMITIR,
      crearCatalogosFaltantes: false,
      crearDelegacionesFaltantes: false,
      distribucionTerritorial: territorial ? [{
        idRegion: 10, nombreRegion: "CUENCA", idDelegacion: 50,
        nombreDelegacion: "TUXTEPEC", filasImportadas: 1,
      }] : null,
    },
    errores: [],
  };
}

const anterior = lote(1, "legado.xlsx", false);
const nuevo = lote(2, "nuevo.xlsx", true);

const preview: ImportacionPreviewResponse = {
  nombreArchivo: "nuevo.xlsx",
  nombreHoja: "INFRACCIONES",
  totalFilas: 1,
  columnasDetectadas: [],
  primeras10Filas: [],
  conteos: {
    delegacionesDetectadas: 1, serviciosDetectados: 0,
    clasesDetectadas: 0, sexosDetectados: 0, encierrosDetectados: 0,
    motivosDetectados: 0, motivosDesconocidos: 0,
  },
  erroresPreliminares: [],
};

function resultado() {
  const panel = screen.getByRole("heading", { name: "Resultado del lote" }).closest("article");
  if (!panel) throw new Error("No se encontró el panel de resultado");
  return within(panel);
}

async function abrirLote(nombre: string) {
  const row = (await screen.findByText(nombre)).closest("tr");
  if (!row) throw new Error("No se encontró el lote");
  fireEvent.click(within(row).getByRole("button", { name: "Ver detalle" }));
}

describe("Historial territorial de importaciones", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(getImportacionesInfracciones).mockResolvedValue([
      anterior.importacion, nuevo.importacion,
    ]);
    vi.mocked(previewImportacionInfracciones).mockResolvedValue(preview);
    vi.mocked(confirmarImportacionInfracciones).mockResolvedValue(nuevo);
  });

  it("muestra el lote histórico seleccionado después de confirmar uno multirregional", async () => {
    vi.mocked(getImportacionInfraccionesDetalle).mockResolvedValue(anterior);
    render(<ImportacionesPage catalogs={null} token="test" onImportCompleted={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Archivo Excel/), {
      target: { files: [new File(["fixture"], "nuevo.xlsx")] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Previsualizar" }));
    await screen.findByText("Filas detectadas");
    fireEvent.click(screen.getByRole("button", { name: "Confirmar importación" }));
    expect(await resultado().findByText("TUXTEPEC")).toBeInTheDocument();
    await abrirLote("legado.xlsx");
    expect(await resultado().findByText("legado.xlsx")).toBeInTheDocument();
    expect(resultado().queryByText("TUXTEPEC")).not.toBeInTheDocument();
    expect(resultado().queryByText("nuevo.xlsx")).not.toBeInTheDocument();
    expect(getImportacionInfraccionesDetalle).toHaveBeenCalledWith("test", 1);
  });

  it("conserva el historial de la consulta más reciente si otra responde tarde", async () => {
    type Resumen = ImportacionDetalleResponse["importacion"];
    let resolverAnterior: (value: Resumen[]) => void = () => {};
    const pendiente = new Promise<Resumen[]>((resolve) => {
      resolverAnterior = resolve;
    });
    vi.mocked(getImportacionesInfracciones)
      .mockReturnValueOnce(pendiente)
      .mockResolvedValueOnce([nuevo.importacion]);

    render(<ImportacionesPage catalogs={null} token="test" onImportCompleted={vi.fn()} />);
    fireEvent.change(screen.getByLabelText("Año"), { target: { value: "2026" } });
    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));

    expect(await screen.findByText("nuevo.xlsx")).toBeInTheDocument();
    expect(getImportacionesInfracciones).toHaveBeenLastCalledWith("test", {
      anio: 2026,
      idRegion: undefined,
    });
    await act(async () => { resolverAnterior([anterior.importacion]); });
    expect(screen.getByText("nuevo.xlsx")).toBeInTheDocument();
    expect(screen.queryByText("legado.xlsx")).not.toBeInTheDocument();
  });

  it("ignora una respuesta tardía de un lote seleccionado anteriormente", async () => {
    let resolverAnterior: (value: ImportacionDetalleResponse) => void = () => {};
    const pendiente = new Promise<ImportacionDetalleResponse>((resolve) => {
      resolverAnterior = resolve;
    });
    vi.mocked(getImportacionInfraccionesDetalle)
      .mockReturnValueOnce(pendiente)
      .mockResolvedValueOnce(nuevo);
    render(<ImportacionesPage catalogs={null} token="test" onImportCompleted={vi.fn()} />);
    await abrirLote("legado.xlsx");
    await abrirLote("nuevo.xlsx");
    expect(await resultado().findByText("TUXTEPEC")).toBeInTheDocument();
    await act(async () => { resolverAnterior(anterior); });
    expect(resultado().getByText("nuevo.xlsx")).toBeInTheDocument();
    expect(resultado().queryByText("legado.xlsx")).not.toBeInTheDocument();
    expect(resultado().getByText("TUXTEPEC")).toBeInTheDocument();
  });
});
