import { NotFoundError } from '../../shared/errors/NotFoundError.js';
import { buildMeta } from '../../shared/pagination/pagination.js';
import type { parsePagination } from '../../shared/pagination/pagination.js';
import type { LeadsRepository } from './leads.repository.js';
import type {
  CreateLeadInput,
  LeadDto,
  PaginatedLeads,
} from './leads.dtos.js';
import type { Lead } from './leads.types.js';

const DEFAULT_STATUS = 'novo';

function toDto(lead: Lead): LeadDto {
  const { tenant_id: _tenantId, ...dto } = lead;
  return dto;
}

function clean(value: string | null | undefined): string | null {
  if (value === undefined || value === null) return null;
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

export class LeadsService {
  constructor(private readonly repo: LeadsRepository) { }

  async create(tenantId: string, input: CreateLeadInput): Promise<LeadDto> {
    const lead = await this.repo.insert({
      tenant_id: tenantId,
      nome: input.nome.trim(),
      email: input.email.trim().toLowerCase(),
      whatsapp: clean(input.whatsapp),
      empresa: clean(input.empresa),
      mensagem: clean(input.mensagem),
      servico_interesse: clean(input.servico_interesse),
      status: DEFAULT_STATUS,
    });
    return toDto(lead);
  }

  async list(
    tenantId: string,
    options: { pagination: ReturnType<typeof parsePagination>; status?: string },
  ): Promise<PaginatedLeads> {
    const { items, total } = await this.repo.list(tenantId, {
      pagination: options.pagination,
      status: options.status,
    });
    return {
      items: items.map(toDto),
      meta: buildMeta(total, options.pagination.page, options.pagination.limit),
    };
  }

  async getById(id: string, tenantId: string): Promise<LeadDto> {
    const lead = await this.repo.findById(id, tenantId);
    if (!lead) throw new NotFoundError('Lead not found');
    return toDto(lead);
  }

  async updateStatus(id: string, tenantId: string, status: string): Promise<LeadDto> {
    const current = await this.repo.findById(id, tenantId);
    if (!current) throw new NotFoundError('Lead not found');
    const lead = await this.repo.updateStatus(id, tenantId, status.trim());
    return toDto(lead);
  }
}
