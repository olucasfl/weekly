-- B5 + B4.
--
-- B5 cria a unicidade de (userId, name) em Category. Se já existirem duas
-- categorias com o mesmo nome para o mesmo usuário, o CREATE UNIQUE INDEX falha e
-- a migration inteira é revertida. O passo abaixo resolve isso ANTES, renomeando
-- as repetidas em vez de apagá-las: apagar levaria junto a cor, e as Tasks e Goals
-- que apontam para elas ficariam sem categoria. Renomear não perde nada e deixa
-- visível na interface o que precisa ser unificado à mão.
UPDATE "Category" c
SET "name" = c."name" || ' (' || d.rn || ')'
FROM (
  SELECT "id",
         ROW_NUMBER() OVER (PARTITION BY "userId", "name" ORDER BY "id") AS rn
  FROM "Category"
) d
WHERE c."id" = d."id" AND d.rn > 1;

-- CreateIndex
CREATE UNIQUE INDEX "Category_userId_name_key" ON "Category"("userId", "name");

-- CreateIndex
-- B4: toda listagem faz `where deletedAt IS NULL` e o índice parava em (userId, type).
CREATE INDEX "Task_userId_type_deletedAt_idx" ON "Task"("userId", "type", "deletedAt");
