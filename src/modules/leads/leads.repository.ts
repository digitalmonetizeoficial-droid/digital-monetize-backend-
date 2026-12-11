import type { SupabaseClient } from '@supabase/supabase-js';
import type { Lead } from './leads.types.js';
import type { CreateLeadInput } from './leads.dtos.js';
import type { Pagination } from '../../shared/pagination/pagination.js';

const LEAD_SELECT =
  'id, tenant_id, nome, email, whatsapp, empresa, mensagem, servico_interesse, status, created_at, updated_at';

export interface LeadListFilters {
  pagination: Pagination;
  status?: string;
}

// Só persistência. Toda query filtra por tenant_id.
export class LeadsRepository {
  constructor(private readonly db: SupabaseClient) { }

  async insert(values: CreateLeadInput & { tenant_id: string; status: string }): Promise<Lead> {
    const { data, error } = await this.db
      .from('leads')
      .insert({
        tenant_id: values.tenant_id,
        nome: values.nome,
        email: values.email,
        whatsapp: values.whatsapp ?? null,
        empresa: values.empresa ?? null,
        mensagem: values.mensagem ?? null,
        servico_interesse: values.servico_interesse ?? null,
        status: values.status,
      })
      .select(LEAD_SELECT)
      .single();
    if (error) throw error;
    return data as Lead;
  }

  async findById(id: string, tenantId: string): Promise<Lead | null> {
    const { data, error } = await this.db
      .from('leads')
      .select(LEAD_SELECT)
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .maybeSingle();
    if (error) throw error;
    return (data as Lead | null) ?? null;
  }

  async list(
    tenantId: string,
    filters: LeadListFilters,
  ): Promise<{ items: Lead[]; total: number }> {
    let query = this.db
      .from('leads')
      .select(LEAD_SELECT, { count: 'exact' })
      .eq('tenant_id', tenantId);

    if (filters.status) query = query.eq('status', filters.status);

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(
        filters.pagination.offset,
        filters.pagination.offset + filters.pagination.limit - 1,
      );
    if (error) throw error;

    return {
      items: (data as Lead[] | null) ?? [],
      total: count ?? 0,
    };
  }

  async updateStatus(id: string, tenantId: string, status: string): Promise<Lead> {
    const { data, error } = await this.db
      .from('leads')
      .update({ status })
      .eq('id', id)
      .eq('tenant_id', tenantId)
      .select(LEAD_SELECT)
      .single();
    if (error) throw error;
    return data as Lead;
  }
}
