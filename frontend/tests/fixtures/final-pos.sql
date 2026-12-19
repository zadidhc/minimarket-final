-- Only for a disposable QA database. Set minimarket.qa_photo_url in the same connection.
INSERT INTO products(category_id,code,name,unit_of_measure,sale_price,image_url,status,tracks_expiration,default_vat_affectation)
SELECT (SELECT min(id) FROM categories), f.code,f.name,f.unit,f.price,
       CASE WHEN f.code='REV-UI-001' THEN current_setting('minimarket.qa_photo_url') ELSE NULL END,
       'ACTIVO',false,'GRAVADO'
FROM (VALUES
 ('REV-UI-001','QA Producto por unidad','NIU',5.00),
 ('REV-UI-002','QA Producto agotado','NIU',2.00),
 ('REV-UI-003','QA Producto fraccionado','KGM',6.00)
) AS f(code,name,unit,price);
INSERT INTO inventories(branch_id,product_id,quantity_on_hand,minimum_stock,average_unit_cost)
SELECT (SELECT branch_id FROM users WHERE username='cajero'),id,
       CASE code WHEN 'REV-UI-001' THEN 1 WHEN 'REV-UI-003' THEN .5 ELSE 0 END,
       CASE code WHEN 'REV-UI-003' THEN .4 ELSE 2 END,1.00
FROM products WHERE code IN ('REV-UI-001','REV-UI-002','REV-UI-003');
