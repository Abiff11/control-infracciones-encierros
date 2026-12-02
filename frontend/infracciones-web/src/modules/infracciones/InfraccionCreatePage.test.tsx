import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import type { CatalogosBundle } from "../../types/catalogos.types";
import InfraccionCreatePage from "./InfraccionCreatePage";

describe("Captura territorial", () => {
  it("requiere región, muestra solo delegaciones activas y limpia el valor al cambiar", () => {
    const plaza = { idRegion: 1, nombreRegion: "PLAZA" };
    const cuenca = { idRegion: 10, nombreRegion: "CUENCA" };
    const catalogs: CatalogosBundle = {
      roles: [], regiones: [plaza, cuenca],
      delegaciones: [
        { idDelegacion: 1, nombreDelegacion: "CENTRO", activo: true, region: plaza },
        { idDelegacion: 10, nombreDelegacion: "CENTRO", activo: false, region: cuenca },
        { idDelegacion: 50, nombreDelegacion: "TUXTEPEC", activo: true, region: cuenca },
      ],
      sexos: [], servicios: [], clasesVehiculo: [], marcasVehiculo: [],
      lineasVehiculo: [], tiposProcedimiento: [], operativos: [],
      estatusInfraccion: [], motivos: [], encierros: [],
    };
    render(<InfraccionCreatePage catalogs={catalogs} loading={false}
      onCreated={vi.fn()} onSubmit={vi.fn()} />);
    const region = screen.getByLabelText("Region");
    const delegacion = screen.getByLabelText("Delegacion");
    expect(delegacion).toBeDisabled();
    fireEvent.change(region, { target: { value: "1" } });
    expect(delegacion).not.toBeDisabled();
    expect(within(delegacion).getByRole("option", { name: "CENTRO" })).toHaveValue("1");
    fireEvent.change(delegacion, { target: { value: "1" } });
    expect(delegacion).toHaveValue("1");
    fireEvent.change(region, { target: { value: "10" } });
    expect(delegacion).toHaveValue("");
    expect(within(delegacion).queryByRole("option", { name: "CENTRO" })).not.toBeInTheDocument();
    expect(within(delegacion).getByRole("option", { name: "TUXTEPEC" })).toHaveValue("50");
  });
});
