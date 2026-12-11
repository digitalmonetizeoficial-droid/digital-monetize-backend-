export interface Lead {
  id: string;
  tenant_id: string;
  nome: string;
  email: string;
  whatsapp: string | null;
  empresa: string | null;
  mensagem: string | null;
  servico_interesse: string | null;
  status: string;
  created_at: string;
  updated_at: string;
}
