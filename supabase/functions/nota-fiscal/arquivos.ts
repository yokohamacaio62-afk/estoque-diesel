// =====================================================================
//  Arquivos da nota: baixa o XML e o DANFE (PDF) da Focus e guarda na pasta
//  PRIVADA "notas-fiscais" do Supabase (o site abre com um link que vence em 5 minutos).
//  Caminho: ambiente/ano-mês/chave-nfe.xml | chave-danfe.pdf | chave-cancelamento.xml
//  Se baixar falhar, a nota continua valendo (a Focus guarda os arquivos): o botão
//  "Atualizar" tenta de novo.
// =====================================================================
import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0'
import type { Focus } from './focus.ts'

const PASTA = 'notas-fiscais'

type Tipo = 'nfe' | 'danfe' | 'cancelamento'
const EXTENSAO: Record<Tipo, { fim: string; tipo: string }> = {
  nfe: { fim: 'nfe.xml', tipo: 'application/xml' },
  danfe: { fim: 'danfe.pdf', tipo: 'application/pdf' },
  cancelamento: { fim: 'cancelamento.xml', tipo: 'application/xml' },
}

/** Onde o arquivo fica na pasta (o mês é o da emissão, para juntar os XMLs do mês para o contador). */
export function caminhoNaPasta(nota: { ambiente: string; chave: string; criado_em: string }, tipo: Tipo) {
  const mes = String(nota.criado_em).slice(0, 7)
  return `${nota.ambiente}/${mes}/${nota.chave}-${EXTENSAO[tipo].fim}`
}

/** Baixa da Focus e guarda na pasta. Devolve o caminho na pasta, ou null se não deu. */
export async function guardarArquivo(
  admin: SupabaseClient,
  focus: Focus,
  caminhoNaFocus: string | null,
  nota: { ambiente: string; chave: string; criado_em: string },
  tipo: Tipo,
): Promise<string | null> {
  if (!caminhoNaFocus || !nota.chave) return null
  try {
    const conteudo = await focus.baixar(caminhoNaFocus)
    const caminho = caminhoNaPasta(nota, tipo)
    const { error } = await admin.storage
      .from(PASTA)
      .upload(caminho, conteudo, { contentType: EXTENSAO[tipo].tipo, upsert: true })
    if (error) throw error
    return caminho
  } catch (erro) {
    console.error('guardar arquivo da nota', tipo, String(erro))
    return null
  }
}
