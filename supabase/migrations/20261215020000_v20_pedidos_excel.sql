-- =====================================================================
--  V20 — PEDIDO EM EXCEL PELO WHATSAPP
--  A pasta privada "pedidos-pdf" (v19) passa a aceitar também a planilha do pedido (.xlsx),
--  mandada ao fornecedor do mesmo jeito: link que vence em 30 dias. Regras de acesso iguais (só admin).
-- =====================================================================
update storage.buckets
   set allowed_mime_types = array['application/pdf', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet']
 where id = 'pedidos-pdf';
