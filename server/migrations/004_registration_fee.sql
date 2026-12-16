-- 004: one-time registration fee (Lacagta Diiwaangelinta), billed on the child's first invoice.
ALTER TABLE invoice_items DROP CONSTRAINT invoice_items_item_type_check;
ALTER TABLE invoice_items ADD CONSTRAINT invoice_items_item_type_check
  CHECK (item_type IN ('tuition', 'bus', 'food', 'registration', 'discount', 'adjustment', 'other'));
