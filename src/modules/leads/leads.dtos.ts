import type { Lead } from './leads.types.js';
import type { PaginatedData } from '../../shared/http/types.js';

export interface CreateLeadInput {
  nome: string;
  email: string;
  whatsapp?: string | null;
  empresa?: string | null;
  mensagem?: string | null;
  servico_interesse?: string | null;
}

export interface UpdateLeadStatusInput {
  status: string;
}

export type LeadDto = Omit<Lead, 'tenant_id'>;
export type PaginatedLeads = PaginatedData<LeadDto>;
