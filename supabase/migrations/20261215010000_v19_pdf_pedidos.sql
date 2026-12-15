-- =====================================================================
--  V19 — PDF DO PEDIDO PELO WHATSAPP (por link)
--  Pasta PRIVADA "pedidos-pdf" no Supabase Storage: o sistema guarda ali o PDF do pedido e manda
--  ao fornecedor um LINK ASSINADO que vence sozinho (30 dias). Sem o link, ninguém abre o arquivo;
--  o endereço não dá para adivinhar. Só administrador envia, troca, vê ou apaga.
-- =====================================================================
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('pedidos-pdf', 'pedidos-pdf', false, 2097152, array['application/pdf'])
on conflict (id) do nothing;

drop policy if exists pedidos_pdf_ver on storage.objects;
create policy pedidos_pdf_ver on storage.objects for select to authenticated
  using (bucket_id = 'pedidos-pdf' and (select private.is_admin()));
drop policy if exists pedidos_pdf_enviar on storage.objects;
create policy pedidos_pdf_enviar on storage.objects for insert to authenticated
  with check (bucket_id = 'pedidos-pdf' and (select private.is_admin()));
drop policy if exists pedidos_pdf_trocar on storage.objects;
create policy pedidos_pdf_trocar on storage.objects for update to authenticated
  using (bucket_id = 'pedidos-pdf' and (select private.is_admin()))
  with check (bucket_id = 'pedidos-pdf' and (select private.is_admin()));
drop policy if exists pedidos_pdf_apagar on storage.objects;
create policy pedidos_pdf_apagar on storage.objects for delete to authenticated
  using (bucket_id = 'pedidos-pdf' and (select private.is_admin()));
