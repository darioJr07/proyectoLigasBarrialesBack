import { Type } from 'class-transformer';
import { IsInt, Min } from 'class-validator';

export class ConsultarCampeonatosComparativaDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  ligaId: number;
}
